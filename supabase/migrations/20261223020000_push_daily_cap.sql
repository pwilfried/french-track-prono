-- #1982: fewer pushes. At most 3 a day per player (Paris day), checked here, in one place, for
-- every send of the « Push notifications » job (private.reminder_due() and private.program_due()).
--
-- - Always sent, and counted: « Pronos oubliés » (forgotten), the evening results (recap), the end
--   of a mercato round (mercato_round) and the lineup to set (lineup). A busy day can go over 3,
--   but nothing else is added after.
-- - Every other one (programme published, announcements, the admin's free push included) is
--   dropped once the limit is reached: written as dropped (reminder_log.dropped,
--   program_alerts.dropped), so it never leaves later, not even the next day.
-- - The admin alert (admin_alert) and the admin's test push are neither limited nor counted.
-- - Several messages due in the same run: the guaranteed ones first, then the others in a fixed
--   order (kind, evening, ref; the programmes last).
--
-- Quiet hours are removed: setting, column and check. A push may leave at any hour.

-- 1. Quiet hours. Every *_due function that checked them loses the check; its body is rewritten
--    from its current definition (the check is the same line everywhere), its grants are kept.
do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f'
      and p.prosrc like '%is_quiet%' and p.proname <> 'is_quiet'
  loop
    v_def := pg_get_functiondef(f.oid);
    v_def := regexp_replace(v_def,
      '\s*and not private\.is_quiet\(p_now, coalesce\(r\.quiet_from, 23\), coalesce\(r\.quiet_to, 8\)\)',
      '', 'g');
    v_def := regexp_replace(v_def, ',? outside (their|the) quiet hours', '', 'g');
    if v_def ~ '(is_quiet|quiet_from|quiet_to)' then
      raise exception 'quiet hours left in %', f.oid::regprocedure;
    end if;
    execute v_def;
  end loop;
end $$;

drop function private.is_quiet(timestamptz, int, int);

drop function save_reminder_settings(boolean, boolean, boolean, boolean, boolean, int, int, int, boolean);
alter table reminder_settings drop column quiet_from, drop column quiet_to;

-- The signed-in player saves their settings (the form checks them first; the table again).
create function save_reminder_settings(
  p_forgotten boolean, p_evening_results boolean, p_manager boolean, p_league boolean,
  p_frenchtrack boolean, p_lead_minutes int, p_trash_talk boolean
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  insert into reminder_settings (user_id, forgotten, evening_results, manager, league, frenchtrack,
                                 trash_talk, lead_minutes)
  values (auth.uid(), p_forgotten, p_evening_results, p_manager, p_league, p_frenchtrack,
          p_trash_talk, p_lead_minutes)
  on conflict (user_id) do update set
    forgotten = excluded.forgotten, evening_results = excluded.evening_results,
    manager = excluded.manager, league = excluded.league, frenchtrack = excluded.frenchtrack,
    trash_talk = excluded.trash_talk, lead_minutes = excluded.lead_minutes, updated_at = now();
end $$;
revoke execute on function save_reminder_settings(boolean, boolean, boolean, boolean, boolean, int, boolean)
  from public, anon;
grant execute on function save_reminder_settings(boolean, boolean, boolean, boolean, boolean, int, boolean)
  to authenticated;

-- 2. The daily limit.
alter table reminder_log add column dropped boolean not null default false;
alter table program_alerts add column dropped boolean not null default false;

-- Neither limited nor counted: the admin alert and the admin's test push.
create function private.push_uncounted(p_kind text, p_ref text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_kind = 'admin_alert'
    or (p_kind = 'admin_push'
        and exists (select 1 from admin_pushes a where 'push:' || a.id = p_ref and a.test))
$$;

-- The pushes a player was sent on the Paris day of p_now, those that count in the limit.
create function private.push_sent_on(p_user uuid, p_now timestamptz default now()) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from reminder_log l
          where l.user_id = p_user and not l.dropped
            and (l.sent_at at time zone 'Europe/Paris')::date = (p_now at time zone 'Europe/Paris')::date
            and not private.push_uncounted(l.kind, l.ref))::int
       + (select count(*) from program_alerts a
          where a.user_id = p_user and not a.dropped
            and (a.notified_at at time zone 'Europe/Paris')::date = (p_now at time zone 'Europe/Paris')::date)::int
$$;

-- Judges the messages due (p_due: [{user_id, kind, evening, ref, payload, devices, source}],
-- source 0 for the reminders, 1 for the programmes): kept = false when the limit drops one.
create function private.push_judge(p_due jsonb, p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb,
               kept boolean)
language sql stable security definer set search_path = public as $$
  with ranked as (
    select d.*,
      private.push_uncounted(d.kind, d.ref) as uncounted,
      d.kind in ('forgotten', 'recap', 'mercato_round', 'lineup') as guaranteed
    from jsonb_to_recordset(p_due)
      as d(user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb, source int)
  ),
  numbered as (
    select r.*,
      row_number() over (partition by r.user_id, r.uncounted
                         order by r.guaranteed desc, coalesce(r.source, 0), r.kind, r.evening, r.ref) as n
    from ranked r
  ),
  sent as (
    select u.user_id, private.push_sent_on(u.user_id, p_now) as sent
    from (select distinct n.user_id from numbered n where not n.uncounted) u
  )
  select n.user_id, n.kind, n.evening, n.ref, n.payload, n.devices,
    n.uncounted or n.guaranteed or coalesce(s.sent, 0) + n.n <= 3
  from numbered n
  left join sent s on s.user_id = n.user_id
$$;

-- Every message due at p_now, judged: the reminders as in 20261221210000_admin_push.sql, then the
-- programmes of 20261113120000_program_alerts.sql as kind 'program', ref = competition slug.
create function private.push_judged(p_now timestamptz default now())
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
          select * from private.admin_push_due(p_now)) m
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

-- The messages to send at p_now. Writes those the limit drops first, so that they never leave
-- (a second call in the same run finds the same messages to send, and nothing more to drop).
-- The messages are judged once per call.
create function private.push_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_judged jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(j)), '[]'::jsonb) into v_judged
  from private.push_judged(p_now) j;

  with dropped as (
    select * from jsonb_to_recordset(v_judged)
      as j(user_id uuid, kind text, evening text, ref text, kept boolean)
    where not j.kept
  ),
  programs as (
    update program_alerts a set notified_at = p_now, dropped = true
    from dropped j, competitions c
    where j.kind = 'program' and c.slug = j.ref and a.competition_id = c.id
      and a.user_id = j.user_id and a.notified_at is null
  )
  insert into reminder_log (user_id, kind, evening, ref, sent_at, dropped)
  select j.user_id, j.kind, j.evening::date, j.ref, p_now, true
  from dropped j where j.kind <> 'program'
  on conflict do nothing;

  return query
    select j.user_id, j.kind, j.evening, j.ref, j.payload, j.devices
    from jsonb_to_recordset(v_judged)
      as j(user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb,
           kept boolean)
    where j.kept;
end $$;

-- The reminders due at p_now, within the limit, with the number of prediction and Manager
-- leagues of the player: the league name ends a message only when they play several leagues of
-- the same game (#1982, replaces #1093).
drop function private.reminder_due(timestamptz);
create function private.reminder_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening text, ref text, payload jsonb, devices jsonb,
               prediction_leagues int, manager_leagues int)
language sql security definer set search_path = public as $$
  select d.user_id, d.kind, d.evening, d.ref, d.payload, d.devices,
    (select count(*) from league_members m where m.user_id = d.user_id)::int,
    (select count(*) from manager_members m where m.user_id = d.user_id)::int
  from private.push_due(p_now) d
  where d.kind <> 'program'
  order by 1, 2, 3, 4
$$;

-- The programmes published, within the limit. One row per player and competition. Most runs
-- have none: they do not judge the reminders a second time.
create or replace function private.program_due()
returns table (user_id uuid, competition_slug text, competition_name text, devices jsonb)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not exists (select 1 from program_alerts a
                 where a.notified_at is null
                   and exists (select 1 from events e where e.competition_id = a.competition_id)) then
    return;
  end if;
  return query
    select d.user_id, d.ref, d.payload ->> 'competition_name', d.devices
    from private.push_due(now()) d
    where d.kind = 'program'
    order by 1, 2;
end $$;

-- 3. Back-office: a player who reached the limit today is not counted as reached by a free push
--    (as in 20261221210000_admin_push.sql otherwise).
create or replace function admin_push_audience(p_target text, p_target_id uuid default null)
returns table (reached int, muted int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the audience' using errcode = '42501';
  end if;
  return query
    select (count(*) filter (where coalesce(r.frenchtrack, true)
                               and private.push_sent_on(p.id, now()) < 3))::int,
           (count(*) filter (where not coalesce(r.frenchtrack, true)))::int
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
      and case p_target
            when 'all' then true
            when 'league' then exists (select 1 from league_members m
                                       where m.league_id = p_target_id and m.user_id = p.id)
            when 'competition' then exists (select 1 from predictions x
                                            where x.competition_id = p_target_id and x.user_id = p.id)
            else false
          end;
end $$;

-- What reached the players: a dropped send did not.
create or replace function admin_pushes_history(p_limit int default 10)
returns table (id uuid, title text, message text, target text, test boolean, send_at timestamptz,
               cancelled boolean, received int, failed int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the sends' using errcode = '42501';
  end if;
  return query
    select a.id, a.title, a.message, a.target, a.test, a.send_at, a.cancelled_at is not null,
           (select count(*) from reminder_log l
            where l.kind = 'admin_push' and l.ref = 'push:' || a.id and not l.dropped)::int,
           a.failed
    from admin_pushes a
    order by a.created_at desc
    limit least(greatest(coalesce(p_limit, 10), 1), 50);
end $$;

revoke execute on function private.push_uncounted(text, text) from public, anon, authenticated;
revoke execute on function private.push_sent_on(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function private.push_judge(jsonb, timestamptz) from public, anon, authenticated;
revoke execute on function private.push_judged(timestamptz) from public, anon, authenticated;
revoke execute on function private.push_due(timestamptz) from public, anon, authenticated;
revoke execute on function private.reminder_due(timestamptz) from public, anon, authenticated;
revoke execute on function private.program_due() from public, anon, authenticated;
