-- #1326: the file of a prediction league in the back-office (mock-up boards/1323), and a new league
-- admin when the one in place is inactive: they keep their account, but nobody can close the season
-- nor change the invite code. The Manager leagues have their own replacement (#2263).
-- - inactive: nothing for 30 days in private.last_activity (sign-in, prediction, reaction), as the
--   filter « Inactifs 30 j » of the players;
-- - the new admin is a member present, neither suspended nor inactive; the former one stays a member;
-- - one line of the Historique, undone by admin_undo_action; one push to each of the two;
-- - never the official league: it belongs to the team.
-- Error codes: 42501 not an admin, P0002 unknown league or member, FT135 the league does not wait
-- for a new admin (official, or its admin is active), FT136 this member is suspended or inactive;
-- those of admin_undo_action (FT068 to FT070).

create function private.is_idle(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select private.last_activity(p_user) < now() - interval '30 days'
$$;
revoke execute on function private.is_idle(uuid) from public, anon, authenticated;

-- 1. The list --------------------------------------------------------------------------------------

-- As in 20261218090000_no_emoji_texts.sql, with `owner_idle`: all the active players are read once.
drop function admin_list_leagues();

create function admin_list_leagues()
returns table (league_id uuid, name text, is_public boolean, owner text,
               created_at timestamptz, member_count bigint, report_count bigint,
               competitions text[], owner_idle boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin lists leagues' using errcode = '42501';
  end if;
  return query
  select l.id, l.name, l.is_public, p.pseudo, l.created_at,
         (select count(*) from league_members m where m.league_id = l.id),
         (select count(*) from league_reports r where r.league_id = l.id),
         coalesce((select array_agg(c.name order by c.starts_on)
                   from league_competitions lc join competitions c on c.id = lc.competition_id
                   where lc.league_id = l.id), '{}'),
         not l.is_official
           and l.owner_id not in (select a from private.active_players(now() - interval '30 days',
                                                                       'infinity') a)
  from leagues l
  left join profiles p on p.id = l.owner_id
  order by l.created_at desc, l.id;
end $$;
revoke execute on function admin_list_leagues() from public, anon;
grant execute on function admin_list_leagues() to authenticated;

-- 2. The file --------------------------------------------------------------------------------------

-- What admin_league_counting does not say: the league itself, and what its members present did
-- lately. `predictions`: made or changed in the last 30 days. Null for an unknown league.
create function admin_league_file(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the file of a league' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'name', l.name, 'is_public', l.is_public, 'is_official', l.is_official,
      'created_at', l.created_at, 'closed', l.closed_at is not null, 'owner_id', l.owner_id,
      'reports', (select count(*) from league_reports r where r.league_id = l.id),
      'jokers', (select count(*) from league_jokers j where j.league_id = l.id),
      'competitions', (select coalesce(jsonb_agg(c.name order by c.starts_on, c.id), '[]')
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'members', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'user_id', m.user_id,
                 'last_active_at', private.last_activity(m.user_id),
                 'idle', private.is_idle(m.user_id),
                 'suspended', private.is_suspended(m.user_id),
                 'predictions', (select count(*) from predictions r
                                 where r.user_id = m.user_id
                                   and greatest(r.created_at, r.updated_at)
                                       >= now() - interval '30 days'))), '[]')
        from league_members m where m.league_id = l.id))
    from leagues l where l.id = p_league);
end $$;
revoke execute on function admin_league_file(uuid) from public, anon;
grant execute on function admin_league_file(uuid) to authenticated;

-- 3. « Désigner » ------------------------------------------------------------------------------------

-- The league changes hands; the caller has checked who, and locked the league.
create function private.hand_league_over(p_league uuid, p_from uuid, p_to uuid) returns void
language sql security definer set search_path = public as $$
  update leagues set owner_id = p_to where id = p_league;
  update league_memberships set role = (case user_id when p_to then 'owner' else 'member' end)::league_role
  where league_id = p_league and user_id in (p_from, p_to);
$$;
revoke execute on function private.hand_league_over(uuid, uuid, uuid)
  from public, anon, authenticated;

-- Returns the line of the Historique, for « Annuler ». The league is locked first: the second of
-- two taps, or of two admins, finds an active admin (FT135).
create function admin_set_league_admin(p_league uuid, p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league leagues;
  v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin names the admin of a league' using errcode = '42501';
  end if;
  select * into v_league from leagues where id = p_league for update;
  if not found then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if v_league.is_official or not private.is_idle(v_league.owner_id) then
    raise exception 'the league has its admin' using errcode = 'FT135';
  end if;
  perform 1 from league_memberships
  where league_id = p_league and user_id = p_user and left_at is null for update;
  if not found then
    raise exception 'unknown member' using errcode = 'P0002';
  end if;
  if private.is_suspended(p_user) or private.is_idle(p_user) then
    raise exception 'suspended or inactive member' using errcode = 'FT136';
  end if;

  perform private.hand_league_over(p_league, v_league.owner_id, p_user);
  insert into admin_actions (admin_id, action, payload, before, after, reversible)
  select auth.uid(), 'moderate_league',
         jsonb_build_object('action', 'name_admin', 'league', p_league, 'name', v_league.name,
           'player', p_user, 'pseudo', n.pseudo, 'former', o.id),
         jsonb_build_object('league_admin', o.pseudo),
         jsonb_build_object('league_admin', n.pseudo), true
  from profiles o, profiles n where o.id = v_league.owner_id and n.id = p_user
  returning id into v_line;
  return v_line;
end $$;
revoke execute on function admin_set_league_admin(uuid, uuid) from public, anon;
grant execute on function admin_set_league_admin(uuid, uuid) to authenticated;

-- « Annuler »: only while the league is still in the hands the line gave it, and the former admin
-- still a member (FT070 otherwise).
create function private.undo_league_admin(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid := (v.payload ->> 'league')::uuid;
  v_former uuid := (v.payload ->> 'former')::uuid;
  v_named uuid := (v.payload ->> 'player')::uuid;
begin
  perform 1 from leagues where id = v_league and owner_id = v_named for update;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform 1 from league_memberships
  where league_id = v_league and user_id = v_former and left_at is null for update;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.hand_league_over(v_league, v_named, v_former);
  perform private.log_admin_change('moderate_league', null,
    v.payload || jsonb_build_object('action', 'undo_name_admin'), v.after, v.before, false);
end $$;
revoke execute on function private.undo_league_admin(admin_actions)
  from public, anon, authenticated;

-- 4. The notification ------------------------------------------------------------------------------

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open',
                  'admin_push', 'replacement_invite', 'replacement_notice', 'replacement_done',
                  'league_admin'));

-- To the new admin and to the former one, once per line of the Historique, within 24 hours, family
-- « Ligues ». Nothing once undone before the job ran: the league is no longer in those hands.
create function private.league_admin_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select m.user_id, 'league_admin'::text, (a.at at time zone 'Europe/Paris')::date, a.id::text,
         jsonb_build_object('league_id', l.id, 'league_name', l.name, 'pseudo', n.pseudo,
                            'named', m.user_id = l.owner_id)
  from admin_actions a
  join leagues l on l.id = (a.payload ->> 'league')::uuid
                and l.owner_id = (a.payload ->> 'player')::uuid
  join profiles n on n.id = l.owner_id
  join league_members m on m.league_id = l.id
    and m.user_id in (l.owner_id, (a.payload ->> 'former')::uuid)
  join profiles p on p.id = m.user_id
  left join reminder_settings r on r.user_id = m.user_id
  where a.at > p_now - interval '24 hours' and a.at <= p_now
    and a.action = 'moderate_league' and a.payload ->> 'action' = 'name_admin'
    and not exists (select 1 from admin_actions u where u.undoes = a.id)
    and p.blocked_at is null
    and coalesce(r.league, true)
    and exists (select 1 from push_subscriptions s where s.user_id = m.user_id)
    and not exists (select 1 from reminder_log g
                    where g.user_id = m.user_id and g.kind = 'league_admin' and g.ref = a.id::text)
$$;
revoke execute on function private.league_admin_due(timestamptz) from public, anon, authenticated;

-- 5. admin_undo_action and private.push_judged, rewritten from their current definitions: a passage
-- not found stops the migration.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['admin_undo_action(uuid)',
          'perform private.undo_report_decision(v);',
          'perform private.undo_report_decision(v);
      elsif v.payload ->> ''action'' = ''name_admin'' then
        perform private.undo_league_admin(v);'],
    array['private.push_judged(timestamptz)',
          'select * from private.manager_replacement_due(p_now)',
          'select * from private.manager_replacement_due(p_now)
          union all
          select * from private.league_admin_due(p_now)']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %', v_change[1];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
