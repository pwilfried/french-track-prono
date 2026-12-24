-- #1316: « Podium à vérifier ». Before a podium of a league counts, the admin sees the suspect
-- groups of accounts, computed here: members of the same league who posted the same podium
-- (same three places, same order) at the same minute on several events of the season. Rules:
-- - the signals read only the predictions (their podium and the minute of their last change) and
--   the day each account was created (Paris time): never an address nor a device;
-- - a pair counts from 3 events with the same podium at the same minute, and on at least 2 in 3
--   of the events both predicted (two players who pick the favourites by chance, or a demo whose
--   predictions were all saved at once, are not flagged); a group is a member with every member
--   paired with them (at most 10, the bound of admin_exclude_from_ranking);
-- - a member already excluded from the league's ranking of that season is left out;
-- - « Rien à reprocher » keeps the podium as it is: the group is no longer flagged for that league
--   and season (podium_flag_dismissals), one reversible line of the Historique; undone, the group
--   is flagged again.
-- Error codes: 42501 not an admin, P0002 unknown league (or a player not one of its members),
-- 22023 invalid input, FT102 that group was already dismissed; and those of admin_undo_action
-- (FT070 when the dismissal is gone since).

create table podium_flag_dismissals (
  id           uuid primary key default gen_random_uuid(),
  league_id    uuid not null references leagues(id) on delete cascade,
  season       int  not null check (season between 2000 and 2100),
  -- Sorted, distinct: the group as admin_podium_flags gives it.
  user_ids     uuid[] not null check (cardinality(user_ids) between 2 and 10),
  dismissed_by uuid references profiles(id) on delete set null,
  dismissed_at timestamptz not null default now(),
  unique (league_id, season, user_ids)
);
alter table podium_flag_dismissals enable row level security;
create policy admin_read on podium_flag_dismissals for select to authenticated
  using ((select is_admin()));
revoke all on podium_flag_dismissals from anon, authenticated;
grant select on podium_flag_dismissals to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet', 'exclude_from_ranking', 'dismiss_podium_flag',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- The suspect groups of the leagues for an athletics season, the most shared events first (20 at
-- most). `user_ids` sorted, `pseudos` in the same order. `same_events`: the events where every member of the group posted the same podium at the
-- same minute; `events`: those where each of them posted one; `same_day`: the accounts were all
-- created the same day.
create function admin_podium_flags(p_season int)
returns table (league_id uuid, league_name text, user_ids uuid[], pseudos text[],
               same_events int, events int, same_day boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the podium flags' using errcode = '42501';
  end if;
  if p_season is null or p_season not between 2000 and 2100 then
    raise exception 'invalid season' using errcode = '22023';
  end if;
  return query
    with season_competitions as materialized (
      -- season_of once per competition, never per prediction.
      select c.id from competitions c where season_of(c.ends_on) = p_season
    ),
    picks as materialized (
      select m.league_id, p.user_id, p.event_id, p.p1, p.p2, p.p3,
             date_trunc('minute', p.updated_at) as at
      from league_memberships m
      join predictions p on p.user_id = m.user_id
      join events e on e.id = p.event_id
      join league_competitions lc on lc.league_id = m.league_id
                                 and lc.competition_id = e.competition_id
      where m.left_at is null
        and e.competition_id in (select id from season_competitions)
        and not exists (select 1 from ranking_exclusions x
                        where x.user_id = m.user_id and x.league_id = m.league_id
                          and x.season = p_season)
    ),
    pairs as (
      select a.league_id, a.user_id as a, b.user_id as b
      from picks a
      join picks b on b.league_id = a.league_id and b.event_id = a.event_id
                  and b.user_id <> a.user_id
      group by a.league_id, a.user_id, b.user_id
      having count(*) filter (where b.at = a.at and b.p1 is not distinct from a.p1
                                and b.p2 is not distinct from a.p2
                                and b.p3 is not distinct from a.p3)
             >= greatest(3, ceil(count(*) * 2 / 3.0))
    ),
    groups as (
      select distinct g.league_id, g.user_ids
      from (select pr.league_id,
                   (select array_agg(u order by u)
                    from unnest(array_agg(pr.b) || pr.a) u) as user_ids
            from pairs pr group by pr.league_id, pr.a) g
      where cardinality(g.user_ids) <= 10
    ),
    counted as (
      select g.league_id, g.user_ids,
             count(*) filter (where per_event.n = cardinality(g.user_ids)
                                and per_event.podiums = 1)::int as same_events,
             count(*) filter (where per_event.n = cardinality(g.user_ids))::int as events
      from groups g
      cross join lateral (
        select k.event_id, count(*) as n, count(distinct (k.p1, k.p2, k.p3, k.at)) as podiums
        from picks k
        where k.league_id = g.league_id and k.user_id = any(g.user_ids)
        group by k.event_id
      ) per_event
      group by g.league_id, g.user_ids
    )
    select c.league_id, l.name::text, c.user_ids,
           (select array_agg(p.pseudo::text order by p.id) from profiles p
            where p.id = any(c.user_ids)),
           c.same_events, c.events,
           (select count(distinct (p.created_at at time zone 'Europe/Paris')::date) = 1
            from profiles p where p.id = any(c.user_ids))
    from counted c
    join leagues l on l.id = c.league_id
    where c.same_events >= 3
      and not exists (select 1 from podium_flag_dismissals d
                      where d.league_id = c.league_id and d.season = p_season
                        and d.user_ids = c.user_ids)
    order by c.same_events desc, l.name, c.user_ids
    limit 20;
end $$;
revoke execute on function admin_podium_flags(int) from public, anon;
grant execute on function admin_podium_flags(int) to authenticated;

-- « Rien à reprocher »: the group (2 to 10 members of the league) is no longer flagged for that
-- season; one reversible line of the Historique. Returns that line.
create function admin_dismiss_podium_flag(p_league uuid, p_season int, p_users uuid[])
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_users uuid[];
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin dismisses a podium flag' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct u order by u), '{}') into v_users from unnest(p_users) u
  where u is not null;
  if p_league is null or cardinality(v_users) not between 2 and 10 or p_season is null
     or p_season not between 2000 and 2100 then
    raise exception 'invalid podium flag' using errcode = '22023';
  end if;
  if not exists (select 1 from leagues where id = p_league)
     or exists (select 1 from unnest(v_users) u
                where not exists (select 1 from league_memberships m
                                  where m.league_id = p_league and m.user_id = u)) then
    raise exception 'unknown league or player' using errcode = 'P0002';
  end if;
  insert into podium_flag_dismissals (league_id, season, user_ids, dismissed_by)
  values (p_league, p_season, v_users, auth.uid())
  on conflict do nothing;
  if not found then
    raise exception 'already dismissed' using errcode = 'FT102';
  end if;

  v_id := gen_random_uuid();
  insert into admin_actions (id, admin_id, action, payload, before, after, reversible)
  values (v_id, auth.uid(), 'dismiss_podium_flag',
          jsonb_build_object('league', p_league,
                             'league_name', (select name from leagues where id = p_league),
                             'season', p_season, 'users', to_jsonb(v_users),
                             'pseudos', (select jsonb_agg(p.pseudo order by p.pseudo)
                                         from profiles p where p.id = any(v_users))),
          jsonb_build_object('dismissed', 0), jsonb_build_object('dismissed', 1), true);
  return v_id;
end $$;
revoke execute on function admin_dismiss_podium_flag(uuid, int, uuid[]) from public, anon;
grant execute on function admin_dismiss_podium_flag(uuid, int, uuid[]) to authenticated;

-- The undo of a dismissal, called by admin_undo_action: the group is flagged again. A dismissal
-- gone since (a league or an account deleted) stops it: FT070.
create function private.undo_podium_flag_dismissal(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_users uuid[];
begin
  select coalesce(array_agg((j #>> '{}')::uuid order by (j #>> '{}')::uuid), '{}') into v_users
  from jsonb_array_elements(v.payload -> 'users') j;
  delete from podium_flag_dismissals d
  where d.league_id = (v.payload ->> 'league')::uuid
    and d.season = (v.payload ->> 'season')::int and d.user_ids = v_users;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.log_admin_change('dismiss_podium_flag', null,
    jsonb_build_object('action', 'undo', 'league', v.payload -> 'league',
                       'league_name', v.payload -> 'league_name',
                       'season', v.payload -> 'season', 'users', v.payload -> 'users',
                       'pseudos', v.payload -> 'pseudos'),
    null, null, false);
end $$;
revoke execute on function private.undo_podium_flag_dismissal(admin_actions)
  from public, anon, authenticated;

-- As in 20261224140000_ranking_exclusions.sql, with the dismissals of the podium flags.
create or replace function admin_undo_action(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v admin_actions;
  v_key text;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select * into v from admin_actions where id = p_id;
  if not found then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  if not v.reversible or v.before is null or v.after is null then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  if exists (select 1 from admin_actions where undoes = p_id) then
    raise exception 'already undone' using errcode = 'FT069';
  end if;
  select k into v_key from jsonb_object_keys(v.before) k limit 1;
  perform set_config('ftp.undoes', p_id::text, true);
  case v.action
    when 'set_rule' then
      if (select value from scoring_rules where key = v_key)
         is distinct from (v.after ->> v_key)::numeric then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform admin_set_scoring_rule(v_key, (v.before ->> v_key)::numeric);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    when 'moderate_club' then
      perform private.undo_club_line(v);
    when 'edit_athlete' then
      perform private.undo_meeting_import(v);
    when 'exclude_from_ranking' then
      perform private.undo_ranking_exclusion(v);
    when 'dismiss_podium_flag' then
      perform private.undo_podium_flag_dismissal(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;
