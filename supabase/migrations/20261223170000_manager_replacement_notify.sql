-- #2271: the replacement of a Manager team (#1984, #2263) told by push, family « Manager »:
--  - replacement_invite: to the invitee, once per invitation, as soon as the job runs (every
--    minute): who goes, the league, the deadline (or, when the creator invited, from when the team
--    is free). Nothing of the team. Opens the invitation;
--  - replacement_notice: to the player the creator wants replaced, once per invitation: who would
--    take the team and until when to refuse (the notice of #2263, shown on the home page too);
--  - replacement_done: once the team is taken, to the one who invited and to the player replaced
--    (once when they are the same), within 24 hours.
-- Only while the invitation is pending and not expired: one cancelled, declined, refused or expired
-- before the job ran is never told. Invite then cancel in a loop does not flood: a player gets at
-- most one replacement_invite (or replacement_notice) a day from the same sender, dropped ones
-- included. None is guaranteed: they count in the limit of 3 a day and are dropped past it
-- (20261223020000_push_daily_cap.sql); the invitation still shows on the home page.
-- There is no block between players: an account blocked by the admin is never told.
alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open',
                  'admin_push', 'replacement_invite', 'replacement_notice', 'replacement_done'));

-- The replacement notifications due at p_now (columns of the other *_due functions).
create function private.manager_replacement_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  with players as (
    -- Not blocked, with a device, the « Manager » family on.
    select p.id as user_id
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and coalesce(r.manager, true)
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
  ),
  pending as (
    select r.*, l.name as league_name, lp.pseudo as leaving_pseudo, ip.pseudo as invitee_pseudo
    from manager_replacements r
    join manager_leagues l on l.id = r.league_id
    join profiles lp on lp.id = r.leaving_id
    join profiles ip on ip.id = r.invitee_id
    where r.status = 'pending' and r.expires_at > p_now and r.created_at <= p_now
      and exists (select 1 from manager_members m
                  where m.league_id = r.league_id and m.user_id = r.leaving_id)
  ),
  asked as (
    -- To the invitee, and to the player the creator wants replaced (a notice still running).
    select r.invitee_id as user_id, 'replacement_invite'::text as kind, r.*
    from pending r
    union all
    select r.leaving_id, 'replacement_notice'::text, r.*
    from pending r
    where r.notice_until is not null and r.notice_until > p_now
  ),
  fresh as (
    -- One per player, kind and sender in a run; none twice, none within 24 hours of another
    -- from the same sender.
    select distinct on (a.user_id, a.kind, a.invited_by) a.*
    from asked a
    join players pl on pl.user_id = a.user_id
    where not exists (select 1 from reminder_log g
                      where g.user_id = a.user_id and g.kind = a.kind and g.ref = a.id::text)
      and not exists (select 1 from reminder_log g
                      join manager_replacements o on o.id::text = g.ref
                      where g.user_id = a.user_id and g.kind = a.kind
                        and o.invited_by = a.invited_by
                        and g.sent_at > p_now - interval '24 hours')
    order by a.user_id, a.kind, a.invited_by, a.created_at, a.id
  )
  select f.user_id, f.kind, (f.created_at at time zone 'Europe/Paris')::date, f.id::text,
    jsonb_build_object('league_id', f.league_id, 'league_name', f.league_name,
                       'invitation_id', f.id, 'leaving_pseudo', f.leaving_pseudo,
                       'invitee_pseudo', f.invitee_pseudo, 'expires_at', f.expires_at,
                       'takes_over_at', f.notice_until)
  from fresh f
  union all
  select t.user_id, 'replacement_done', (r.answered_at at time zone 'Europe/Paris')::date,
    r.id::text,
    jsonb_build_object('league_id', r.league_id, 'league_name', l.name, 'invitation_id', r.id,
                       'leaving_pseudo', lp.pseudo, 'invitee_pseudo', ip.pseudo,
                       'replaced', t.user_id = r.leaving_id)
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles lp on lp.id = r.leaving_id
  join profiles ip on ip.id = r.invitee_id
  cross join lateral (select r.leaving_id union select r.invited_by) t(user_id)
  join players pl on pl.user_id = t.user_id
  where r.status = 'accepted' and r.answered_at > p_now - interval '24 hours'
    and r.answered_at <= p_now
    and t.user_id <> r.invitee_id
    and not exists (select 1 from reminder_log g
                    where g.user_id = t.user_id and g.kind = 'replacement_done'
                      and g.ref = r.id::text)
$$;
revoke execute on function private.manager_replacement_due(timestamptz)
  from public, anon, authenticated;

-- As in 20261223020000_push_daily_cap.sql, with the replacements.
create or replace function private.push_judged(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb,
               kept boolean)
language sql stable security definer set search_path = public as $$
  with due as (
    select p.user_id, p.kind, p.evening, ''::text as ref, p.payload, p.devices, 0 as source
    from private.prediction_reminder_due(p_now) p
    union all
    select m.user_id, m.kind, m.evening::text, m.ref, m.payload,
      (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
       from push_subscriptions s where s.user_id = m.user_id), 0
    from (select * from private.manager_reminder_due(p_now)
          union all
          select * from private.moment_reaction_due(p_now)
          union all
          select * from private.mercato_reveal_due(p_now)
          union all
          select * from private.trash_talk_due(p_now)
          union all
          select * from private.trophy_due(p_now)
          union all
          select * from private.scout_due(p_now)
          union all
          select * from private.sabotaged_due(p_now)
          union all
          select * from private.admin_alert_due(p_now)
          union all
          select * from private.community_due(p_now)
          union all
          select * from private.suggestion_done_due(p_now)
          union all
          select * from private.mercato_open_due(p_now)
          union all
          select * from private.admin_push_due(p_now)
          union all
          select * from private.manager_replacement_due(p_now)) m
    union all
    -- The programmes published: not sent yet, the competition has an event, the player is not
    -- blocked and has a device.
    select a.user_id, 'program', (p_now at time zone 'Europe/Paris')::date::text, c.slug,
      jsonb_build_object('competition_slug', c.slug, 'competition_name', c.name),
      (select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
       from push_subscriptions s where s.user_id = a.user_id), 1
    from program_alerts a
    join competitions c on c.id = a.competition_id
    join profiles p on p.id = a.user_id
    where a.notified_at is null
      and p.blocked_at is null
      and exists (select 1 from events e where e.competition_id = c.id)
      and exists (select 1 from push_subscriptions s where s.user_id = a.user_id)
  )
  select j.* from private.push_judge(
    (select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) from due d), p_now) j
$$;

revoke execute on function private.push_judged(timestamptz) from public, anon, authenticated;
