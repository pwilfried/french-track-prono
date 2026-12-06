-- #1200 (v0.37): a predictions league is ranked by athletics season (#1225), and its admin closes
-- and reopens it. Rules of the owner (23 and 29 Nov. 2026), same as src/domain/league-season.ts:
-- - the league lives on from one season to the next (same members, name, code and feed), its
--   ranking starts again at zero each season: only the events of its competitions of that season
--   count (a competition belongs to the season of its last day);
-- - one ranking per league and season. Once the season is over and every event of the league's
--   competitions of that season has its points, the daily task freezes it for good in
--   `league_season_rankings` (as `manager_honours`, #434): scores computed again afterwards do
--   not change it. No league is closed automatically at the cutover;
-- - the admin of the league (its creator) or of the app closes it while none of its events is in
--   progress (between its lock and its points): its ranking of the season is frozen, the trophies
--   are drawn (admin_trophy_facts tells the league is closed), and the league is read only (its
--   feed stays): no league prediction, no joker, no arrival, refused here even on a direct call;
-- - closed in the season still running, « Rouvrir » takes the season back with its points (the
--   frozen ranking and the trophies of the closure are taken back, drawn again at the next
--   closure or at the end of the season); closed in a season now over, « Relancer » starts the new
--   season at zero, the old ranking stays frozen. Adding a competition to a closed league does
--   the same. A frozen ranking of a season over is never touched;
-- - predictions leagues only: Manager leagues have their own season (manager_honours).
-- Error codes: 42501 not signed in / not the admin of the league, P0002 unknown league, FT062 an
-- event of the league is in progress, FT063 the league is closed, FT064 a frozen ranking never
-- changes.

alter table leagues add column closed_at timestamptz;

-- The frozen ranking of a league for a season: [{user_id, points, rank}], first first.
create table league_season_rankings (
  league_id uuid not null references leagues(id) on delete cascade,
  season    int  not null check (season between 2000 and 2100),
  standings jsonb not null check (jsonb_typeof(standings) = 'array'),
  frozen_at timestamptz not null default now(),
  primary key (league_id, season)
);
alter table league_season_rankings enable row level security;
create policy members_read on league_season_rankings for select to authenticated
  using (is_league_member(league_id) or is_admin());
revoke insert, update, delete, truncate on league_season_rankings from anon, authenticated;
grant select on league_season_rankings to authenticated;

create function private.refuse_ranking_change() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'a frozen ranking never changes' using errcode = 'FT064';
end $$;
create trigger trg_refuse_ranking_change before update on league_season_rankings
  for each row execute function private.refuse_ranking_change();

-- The day of now, Paris time: the seasons are counted on it.
create function private.paris_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Paris')::date
$$;
revoke execute on function private.paris_today() from public, anon, authenticated;

-- The points of an event exist: its scores are computed, or it has a result and nobody to score.
create function private.event_scored(p_event uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from score_events s where s.event_id = p_event)
      or exists (select 1 from events e where e.id = p_event and e.status = 'finished'
                   and not exists (select 1 from predictions p where p.event_id = p_event))
$$;
revoke execute on function private.event_scored(uuid) from public, anon, authenticated;

-- True while an event of the league is in progress: locked, its points not there yet.
create function private.league_in_progress(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_competitions lc
                 join events e on e.competition_id = lc.competition_id
                 where lc.league_id = p_league and e.lock_at <= now()
                   and not private.event_scored(e.id))
$$;
revoke execute on function private.league_in_progress(uuid) from public, anon, authenticated;

-- The points of each member, present or gone (#1202), in a season of the league: the predictions
-- added to the league on the events of its competitions of that season, locked while they were a
-- member, the joker of each line included. Counted like private.league_member_points.
create function private.league_season_points(p_league uuid, p_season int)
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
  group by m.user_id
$$;
revoke execute on function private.league_season_points(uuid, int)
  from public, anon, authenticated;

-- The ranking of a league for a season, computed now: [{user_id, points, rank}], first first, a
-- tie sharing the rank.
create function private.league_season_standings(p_league uuid, p_season int) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.user_id, 'points', x.points,
                                               'rank', x.rank)
                            order by x.rank, x.user_id), '[]'::jsonb)
  from (select p.user_id, p.points, (rank() over (order by p.points desc))::int as rank
        from private.league_season_points(p_league, p_season) p) x
$$;
revoke execute on function private.league_season_standings(uuid, int)
  from public, anon, authenticated;

-- Freezes the ranking of a league for a season, once: an existing one is never replaced.
create function private.freeze_league_season(p_league uuid, p_season int) returns void
language sql security definer set search_path = public as $$
  insert into league_season_rankings (league_id, season, standings)
  values (p_league, p_season, private.league_season_standings(p_league, p_season))
  on conflict (league_id, season) do nothing
$$;
revoke execute on function private.freeze_league_season(uuid, int)
  from public, anon, authenticated;

-- A season of the league is finished: over, and every event of its competitions of that season
-- has its points.
create function private.league_season_finished(p_league uuid, p_season int) returns boolean
language sql stable security definer set search_path = public as $$
  select season_of(private.paris_today()) > p_season
     and not exists (select 1 from league_competitions lc
                     join competitions c on c.id = lc.competition_id
                     join events e on e.competition_id = c.id
                     where lc.league_id = p_league and season_of(c.ends_on) = p_season
                       and not private.event_scored(e.id))
$$;
revoke execute on function private.league_season_finished(uuid, int)
  from public, anon, authenticated;

-- The daily task: freezes the ranking of every finished season of every predictions league.
create function private.freeze_league_seasons() returns void
language sql security definer set search_path = public as $$
  insert into league_season_rankings (league_id, season, standings)
  select s.league_id, s.season, private.league_season_standings(s.league_id, s.season)
  from (select distinct lc.league_id, season_of(c.ends_on) as season
        from league_competitions lc join competitions c on c.id = lc.competition_id) s
  where private.league_season_finished(s.league_id, s.season)
  on conflict (league_id, season) do nothing
$$;
revoke execute on function private.freeze_league_seasons() from public, anon, authenticated;
select cron.schedule('league-seasons', '15 3 * * *', 'select private.freeze_league_seasons()');

-- The ranking of a league for a season, for its members and the admins: the frozen one when there
-- is one, otherwise the one computed now. 42501 for anybody else.
create function league_season_ranking(p_league uuid, p_season int)
returns table (user_id uuid, points bigint, rank int, frozen boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_frozen jsonb;
begin
  if auth.uid() is null or not (is_league_member(p_league) or is_admin()) then
    raise exception 'members only' using errcode = '42501';
  end if;
  select standings into v_frozen from league_season_rankings
  where league_id = p_league and season = p_season;
  if v_frozen is null then
    v_frozen := private.league_season_standings(p_league, p_season);
    return query
      select (x ->> 'user_id')::uuid, (x ->> 'points')::bigint, (x ->> 'rank')::int, false
      from jsonb_array_elements(v_frozen) x;
  else
    return query
      select (x ->> 'user_id')::uuid, (x ->> 'points')::bigint, (x ->> 'rank')::int, true
      from jsonb_array_elements(v_frozen) x;
  end if;
end $$;
revoke execute on function league_season_ranking(uuid, int) from public, anon;
grant execute on function league_season_ranking(uuid, int) to authenticated;

-- Takes a closed league back: the frozen rankings of the seasons not over yet and their trophies
-- go (drawn again at the next closure or at the end of the season); those of a season over stay.
create function private.reopen_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_season int := season_of(private.paris_today());
begin
  delete from league_season_rankings where league_id = p_league and season >= v_season;
  delete from trophies where league_id = p_league and season >= v_season;
  update leagues set closed_at = null where id = p_league;
end $$;
revoke execute on function private.reopen_league(uuid) from public, anon, authenticated;

-- The creator of the league, or an admin of the app: returns the creator. 42501, P0002 otherwise.
create function private.league_admin_check(p_league uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select owner_id into v_owner from leagues where id = p_league for update;
  if v_owner is null then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if v_owner <> auth.uid() and not is_admin() then
    raise exception 'only the admin of the league' using errcode = '42501';
  end if;
  return v_owner;
end $$;
revoke execute on function private.league_admin_check(uuid) from public, anon, authenticated;

-- Closes a predictions league: its ranking of its latest season (not after today's) is frozen, it
-- becomes read only. Closing a closed league does nothing. FT062 while an event is in progress.
create function close_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid := private.league_admin_check(p_league);
  v_season int;
begin
  if (select closed_at is not null from leagues where id = p_league) then
    return;
  end if;
  if private.league_in_progress(p_league) then
    raise exception 'an event of the league is in progress' using errcode = 'FT062';
  end if;
  select max(season_of(c.ends_on)) into v_season
  from league_competitions lc join competitions c on c.id = lc.competition_id
  where lc.league_id = p_league and season_of(c.ends_on) <= season_of(private.paris_today());
  if v_season is not null then
    perform private.freeze_league_season(p_league, v_season);
  end if;
  update leagues set closed_at = now() where id = p_league;
  if v_owner <> auth.uid() then
    perform private.log_admin_action('moderate_league', null,
      jsonb_build_object('league', p_league, 'action', 'close'));
  end if;
end $$;
revoke execute on function close_league(uuid) from public, anon;
grant execute on function close_league(uuid) to authenticated;

-- Reopens (same season) or relaunches (a new season) a closed league. An open league: nothing.
create function reopen_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_owner uuid := private.league_admin_check(p_league);
begin
  if (select closed_at is null from leagues where id = p_league) then
    return;
  end if;
  perform private.reopen_league(p_league);
  if v_owner <> auth.uid() then
    perform private.log_admin_action('moderate_league', null,
      jsonb_build_object('league', p_league, 'action', 'reopen'));
  end if;
end $$;
revoke execute on function reopen_league(uuid) from public, anon;
grant execute on function reopen_league(uuid) to authenticated;

-- A closed league refuses any league prediction, joker and arrival (a newcomer or a member coming
-- back), whoever writes. FT063.
create function private.refuse_closed_league() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only league_memberships is updated here: a member coming back is an arrival.
  if tg_op = 'UPDATE' then
    if not (old.left_at is not null and new.left_at is null) then
      return new;
    end if;
  end if;
  if exists (select 1 from leagues where id = new.league_id and closed_at is not null) then
    raise exception 'the league is closed' using errcode = 'FT063';
  end if;
  return new;
end $$;
create trigger trg_refuse_closed_league before insert on league_predictions
  for each row execute function private.refuse_closed_league();
create trigger trg_refuse_closed_league before insert on league_joker_plays
  for each row execute function private.refuse_closed_league();
create trigger trg_refuse_closed_league before insert or update of left_at on league_memberships
  for each row execute function private.refuse_closed_league();

-- A competition added to a closed league (by its creator, add_league_competition) reopens it, or
-- relaunches it for a new season.
create function private.reopen_league_on_competition() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from leagues where id = new.league_id and closed_at is not null) then
    perform private.reopen_league(new.league_id);
  end if;
  return new;
end $$;
create trigger trg_reopen_league_on_competition before insert on league_competitions
  for each row execute function private.reopen_league_on_competition();

-- As in 20261129130000_league_departures.sql, a closed league has nothing left to predict: it
-- leaves « Découvrir » and its invite says so.
create or replace function private.league_has_event_to_predict(p_league uuid)
returns boolean language sql stable set search_path = public as $$
  select not exists (select 1 from leagues l where l.id = p_league and l.closed_at is not null)
     and (not exists (select 1 from league_competitions lc where lc.league_id = p_league)
          or exists (
            select 1 from league_competitions lc
            where lc.league_id = p_league
              and (exists (select 1 from events e where e.competition_id = lc.competition_id
                           and e.lock_at > now())
                   or not exists (select 1 from events e
                                  where e.competition_id = lc.competition_id))
          ))
$$;

-- As in 20261205120000_athletics_season.sql, one shelf per season: a predictions league is drawn
-- for each season it has a competition in, with only the competitions and jokers of that season,
-- and tells whether its admin closed it (its ranking is final then).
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
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;
