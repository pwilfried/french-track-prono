-- #1316: the admin excludes a cheater from the ranking of a season, a league's or the general one.
-- Decision of the owner (29 Nov. 2026): a trophy is never taken back alone; the player leaves the
-- ranking, and the next draw of the trophies (#1134) makes the podium again. Rules:
-- - an exclusion is (player, league or null for the general ranking, athletics season). The
--   player's predictions and points stay: they only leave that ranking (the league ranking of that
--   season, its frozen ranking and its trophies; or the general and club rankings of that season,
--   and the laurels);
-- - several accounts at once (the linked accounts of the mock-up), one line of the Historique;
-- - the reason is a code picked from ready ones, never shown to the players: the table is read by
--   the admin only, the members of a league read the excluded players through
--   league_ranking_exclusions, without the reason;
-- - undone from the Historique (admin_undo_action): back to the state before. A frozen ranking of
--   the league for that season is frozen again at once, both ways;
-- - an account deleted takes its exclusions with it (cascade); the past seasons are not drawn again.
-- Error codes: 42501 not an admin, P0002 unknown player or league (or not one of its members),
-- 22023 invalid input, FT101 every player given is already excluded from that ranking; and those of
-- admin_undo_action (FT068, FT069, FT070 when an exclusion is gone since).

create table ranking_exclusions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  -- Null: the general ranking.
  league_id   uuid references leagues(id) on delete cascade,
  season      int  not null check (season between 2000 and 2100),
  reason      text not null check (reason in ('multi_account', 'copied_predictions', 'other')),
  excluded_by uuid references profiles(id) on delete set null,
  excluded_at timestamptz not null default now()
);
create unique index ranking_exclusions_once on ranking_exclusions
  (user_id, coalesce(league_id, '00000000-0000-0000-0000-000000000000'::uuid), season);
create index ranking_exclusions_league on ranking_exclusions (league_id, season);
alter table ranking_exclusions enable row level security;
create policy admin_read on ranking_exclusions for select to authenticated
  using ((select is_admin()));
revoke all on ranking_exclusions from anon, authenticated;
grant select on ranking_exclusions to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet', 'exclude_from_ranking',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- A frozen ranking of the league for the season is frozen again (after an exclusion or its undo);
-- none frozen yet: nothing to do, the daily task freezes it with the exclusions.
create function private.refreeze_league_season(p_league uuid, p_season int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_league is not null
     and exists (select 1 from league_season_rankings
                 where league_id = p_league and season = p_season) then
    delete from league_season_rankings where league_id = p_league and season = p_season;
    perform private.freeze_league_season(p_league, p_season);
  end if;
end $$;
revoke execute on function private.refreeze_league_season(uuid, int)
  from public, anon, authenticated;

-- Excludes the players given (1 to 10) from the ranking of a league (null: the general ranking) for
-- an athletics season, with a reason code; one reversible line of the Historique. Returns that line.
create function admin_exclude_from_ranking(p_users uuid[], p_league uuid, p_season int,
                                           p_reason text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_users uuid[];
  v_added uuid[];
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin excludes a player' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_users from unnest(p_users) u
  where u is not null;
  if cardinality(v_users) not between 1 and 10 or p_season is null
     or p_season not between 2000 and 2100
     or p_reason is null or p_reason not in ('multi_account', 'copied_predictions', 'other') then
    raise exception 'invalid exclusion' using errcode = '22023';
  end if;
  if p_league is not null and not exists (select 1 from leagues where id = p_league) then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if exists (select 1 from unnest(v_users) u
             where not exists (select 1 from profiles p where p.id = u)
                or (p_league is not null
                    and not exists (select 1 from league_memberships m
                                    where m.league_id = p_league and m.user_id = u))) then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;

  with added as (
    insert into ranking_exclusions (user_id, league_id, season, reason, excluded_by)
    select u, p_league, p_season, p_reason, auth.uid() from unnest(v_users) u
    on conflict do nothing
    returning user_id
  )
  select coalesce(array_agg(user_id order by user_id), '{}') into v_added from added;
  if cardinality(v_added) = 0 then
    raise exception 'already excluded' using errcode = 'FT101';
  end if;
  perform private.refreeze_league_season(p_league, p_season);

  v_id := gen_random_uuid();
  insert into admin_actions (id, admin_id, action, payload, before, after, reversible, reason)
  values (v_id, auth.uid(), 'exclude_from_ranking',
          jsonb_build_object('league', p_league,
                             'league_name', (select name from leagues where id = p_league),
                             'season', p_season, 'users', to_jsonb(v_added),
                             'pseudos', (select jsonb_agg(p.pseudo order by p.pseudo)
                                         from profiles p where p.id = any(v_added))),
          jsonb_build_object('excluded', 0),
          jsonb_build_object('excluded', cardinality(v_added)), true, p_reason);
  return v_id;
end $$;
revoke execute on function admin_exclude_from_ranking(uuid[], uuid, int, text)
  from public, anon;
grant execute on function admin_exclude_from_ranking(uuid[], uuid, int, text) to authenticated;

-- The undo of an exclusion line, called by admin_undo_action: the players are back in the ranking,
-- exactly as before. An exclusion gone since (an account deleted) stops it: FT070.
create function private.undo_ranking_exclusion(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid := (v.payload ->> 'league')::uuid;
  v_season int := (v.payload ->> 'season')::int;
  v_users uuid[];
  v_gone int;
begin
  select coalesce(array_agg((j #>> '{}')::uuid), '{}') into v_users
  from jsonb_array_elements(v.payload -> 'users') j;
  with gone as (
    delete from ranking_exclusions x
    where x.user_id = any(v_users) and x.league_id is not distinct from v_league
      and x.season = v_season
    returning 1
  )
  select count(*) into v_gone from gone;
  if v_gone <> cardinality(v_users) then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.refreeze_league_season(v_league, v_season);
  perform private.log_admin_change('exclude_from_ranking', null,
    jsonb_build_object('action', 'undo', 'league', v_league,
                       'league_name', v.payload -> 'league_name', 'season', v_season,
                       'users', v.payload -> 'users', 'pseudos', v.payload -> 'pseudos'),
    null, null, false);
end $$;
revoke execute on function private.undo_ranking_exclusion(admin_actions)
  from public, anon, authenticated;

-- As in 20261223040000_meeting_import_undo.sql, with the exclusions of #1316.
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
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;

-- What the league ranking leaves out (#1316): for each member excluded from a season of the
-- league, the league's competitions of that season. Members (and the admin) only; no reason.
create function league_ranking_exclusions(p_league uuid)
returns table (user_id uuid, competition_slug text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (is_league_member(p_league) or is_admin()) then
    raise exception 'members only' using errcode = '42501';
  end if;
  return query
    select x.user_id, c.slug
    from ranking_exclusions x
    join league_competitions lc on lc.league_id = x.league_id
    join competitions c on c.id = lc.competition_id and season_of(c.ends_on) = x.season
    where x.league_id = p_league
    order by x.user_id, c.slug;
end $$;
revoke execute on function league_ranking_exclusions(uuid) from public, anon;
grant execute on function league_ranking_exclusions(uuid) to authenticated;

-- As in 20261222210000_season_rankings_hide_drafts.sql: a player excluded from the general ranking
-- of a season (#1316) leaves the general, family and club rankings of that season.
create or replace function private.ranking_totals(p_competitions text[], p_family text)
returns table (user_id uuid, points int, perfect_podiums int, winners_found int)
language sql stable set search_path = public, pg_temp as $$
  -- The excluded players of each competition asked, computed once: season_of (not inlined, it
  -- sets search_path) runs per competition, never per line of points. A direct read of the table:
  -- the callers (ranking_page, club_ranking) are security definer.
  with excluded as materialized (
    select x.user_id, c.id as competition_id
    from ranking_exclusions x
    join competitions c on c.slug = any(p_competitions) and season_of(c.ends_on) = x.season
    where x.league_id is null
  )
  select s.user_id, sum(s.points)::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
  from competitions co
  join score_events s on s.competition_id = co.id
  join profiles p on p.id = s.user_id
  where co.slug = any(p_competitions)
    and (not co.is_draft or is_admin())
    and (p.blocked_at is null or p.id = auth.uid() or is_admin())
    and (p_family is null
         or s.user_id in (select a.profile_id from private.family_ranking_animals() a
                          where a.animal = p_family))
    and not exists (select 1 from excluded x
                    where x.user_id = s.user_id and x.competition_id = co.id)
  group by s.user_id
$$;
revoke execute on function private.ranking_totals(text[], text) from public, anon, authenticated;

-- As in 20261206090000_league_seasons.sql: a member excluded from the season (#1316) is out of the
-- league ranking of that season, so out of its frozen ranking.
create or replace function private.league_season_points(p_league uuid, p_season int)
returns table (user_id uuid, points bigint)
language sql stable security definer set search_path = public as $$
  select m.user_id,
         coalesce(sum(coalesce((s.detail -> 'jokers' ->> jp.kind)::int, s.points)) filter (
           where e.lock_at >= m.joined_at
             and (m.left_at is null or e.lock_at < m.left_at)
             and not exists (select 1 from league_member_absences a
                             where a.league_id = m.league_id and a.user_id = m.user_id
                               and e.lock_at >= a.left_at and e.lock_at < a.back_at)
             and exists (select 1 from league_predictions lp
                         where lp.league_id = m.league_id and lp.user_id = m.user_id
                           and lp.event_id = s.event_id)), 0)::bigint
  from league_memberships m
  left join (league_competitions lc
             join competitions c on c.id = lc.competition_id
                                and season_of(c.ends_on) = p_season)
         on lc.league_id = m.league_id
  left join score_events s on s.user_id = m.user_id and s.competition_id = lc.competition_id
                           and s.event_id is not null
  left join events e on e.id = s.event_id
  left join league_joker_plays jp on jp.league_id = m.league_id and jp.user_id = m.user_id
                                 and jp.event_id = s.event_id
  where m.league_id = p_league
    and not exists (select 1 from ranking_exclusions x
                    where x.user_id = m.user_id and x.league_id = p_league
                      and x.season = p_season)
  group by m.user_id
$$;
revoke execute on function private.league_season_points(uuid, int)
  from public, anon, authenticated;

-- As in 20261206090000_league_seasons.sql, with the exclusions of the season (#1316): the draw
-- leaves each excluded player out of that ranking and makes its podium again.
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_competitions as (
    select lc.league_id, lc.competition_id, lc.added_at, c.slug, c.ends_on
    from league_competitions lc join competitions c on c.id = lc.competition_id
    where season_of(c.ends_on) = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'closed', l.closed_at is not null,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', sc.slug, 'ends_on', sc.ends_on,
                                                           'added_at', sc.added_at)
                                        order by sc.ends_on, sc.slug)
                       from season_competitions sc where sc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object(
                                  'user_id', jp.user_id,
                                  'event_id', jp.event_id,
                                  'kind', jp.kind,
                                  'target_id', jp.target_id,
                                  'mark', jp.mark,
                                  'played_at', jp.played_at,
                                  'missed', private.joker_given_back(jp.league_id, jp.user_id,
                                                                     jp.event_id, jp.kind))
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp join events e on e.id = jp.event_id
                          where jp.league_id = l.id
                            and exists (select 1 from season_competitions sc
                                        where sc.league_id = l.id
                                          and sc.competition_id = e.competition_id)),
                         '[]'::jsonb)
    ) as j
    from leagues l
    where exists (select 1 from season_competitions sc where sc.league_id = l.id)
  )
  select jsonb_build_object(
    'witness_id', (select witness_id from trophy_settings),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where season_of(c.ends_on) = p_season), '[]'::jsonb),
    'leagues', coalesce((select jsonb_agg(j) from league_json), '[]'::jsonb),
    'manager', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', h.league_id,
               'league_name', coalesce(ml.name, ''),
               'ended_at', h.ended_at,
               'standings', (select jsonb_agg(jsonb_build_object('user_id', x ->> 'user_id',
                                                                 'rank', (x ->> 'rank')::int))
                             from jsonb_array_elements(h.standings) x))
             order by h.ended_at, h.league_id)
      from manager_honours h left join manager_leagues ml on ml.id = h.league_id
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'league_id', x.league_id)
                       order by x.league_id nulls first, x.user_id)
      from ranking_exclusions x where x.season = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
