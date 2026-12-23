-- French Track Manager (#2100, replaces the rule of #644): the creator chooses the number of
-- players, 4, 6, 8 or 10, then the competitions; the app chooses the format.
--   With N players and J matchdays (the competitions the season counts): a home-and-away
--   (2 × (N − 1) duel matchdays) once J ≥ 2 × (N − 1); a single round (N − 1 duel matchdays,
--   each pair meets once) once N − 1 ≤ J < 2 × (N − 1); under N − 1, no launch (FT028). The
--   matchdays left over, at the end, are bonus matchdays, as before.
--   The minimum of 6 competitions goes: at the creation and before the launch, the creator keeps
--   at least N − 1 competitions (FT027).
--   season_legs  1 (single round) or 2 (home-and-away), frozen when the mercato opens (launched
--                by the creator or opened by the job) from the competitions counted then. Null
--                before; the leagues already open keep their home-and-away (2).
--   The creator changes the number of players while the mercato is not open, never under the
--   players already in (FT025); a league is full at it (54000, private.enter_manager_league
--   locks the league row, so two players joining at once never go beyond).
-- The same rules are in src/domain/manager-league.ts and src/domain/manager-schedule.ts.

alter table manager_leagues
  add column season_legs smallint check (season_legs in (1, 2));
update manager_leagues set season_legs = 2 where mercato_opened_at is not null;

-- The legs of `p_players` over `p_competitions` matchdays: 2, 1, or null when too few.
create function private.manager_season_legs(p_players int, p_competitions int) returns int
language sql immutable set search_path = public as $$
  select case when p_players is null or p_players not in (4, 6, 8, 10)
                   or coalesce(p_competitions, 0) < p_players - 1 then null
              when p_competitions >= 2 * (p_players - 1) then 2
              else 1 end
$$;
revoke execute on function private.manager_season_legs(int, int) from public, anon, authenticated;

-- How many competitions of a league the season counts for a mercato opening at `p_at`: those
-- whose first event starts at least 1 hour after its first round (#1166).
create function private.manager_counted_competitions(p_league uuid, p_at timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int
  from manager_leagues l
  cross join lateral unnest(l.competition_ids) as e(id)
  where l.id = p_league
    and private.manager_first_event(e.id)
        >= p_at + private.manager_first_round(l.rules) + interval '1 hour'
$$;
revoke execute on function private.manager_counted_competitions(uuid, timestamptz)
  from public, anon, authenticated;

-- The format a league would play if its mercato opened as planned (at its time, else now); once
-- open, the frozen one.
create function private.manager_planned_legs(p_league uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(l.season_legs, private.manager_season_legs(l.player_target,
    private.manager_counted_competitions(l.id, greatest(coalesce(l.mercato_starts_at, now()), now()))))
  from manager_leagues l
  where l.id = p_league
$$;
revoke execute on function private.manager_planned_legs(uuid) from public, anon, authenticated;

-- As in #644, with the minimum of the players: at least N − 1 competitions (else FT027).
drop function private.manager_chosen_competitions(uuid[]);
create function private.manager_chosen_competitions(p_competitions uuid[], p_players int)
returns uuid[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_wanted int := coalesce((select count(distinct id) from unnest(p_competitions) id), 0);
  v_chosen uuid[];
begin
  select array_agg(competition_id order by first_event_at, name) into v_chosen
  from list_manager_available_competitions()
  where competition_id = any(p_competitions);
  if private.manager_season_legs(p_players, v_wanted) is null
     or coalesce(array_length(v_chosen, 1), 0) <> v_wanted then
    raise exception 'competitions refused' using errcode = 'FT027';
  end if;
  return v_chosen;
end $$;
revoke execute on function private.manager_chosen_competitions(uuid[], int)
  from public, anon, authenticated;

-- The number of players a creator may choose (else FT025).
create function private.check_manager_players(p_players int) returns void
language plpgsql immutable set search_path = public as $$
begin
  if p_players is null or p_players not in (4, 6, 8, 10) then
    raise exception 'player target refused' using errcode = 'FT025';
  end if;
end $$;
revoke execute on function private.check_manager_players(int) from public, anon, authenticated;

-- As in #644, the number of players chosen by the creator.
drop function create_manager_league(text, boolean, uuid[]);
create function create_manager_league(
  p_name text, p_public boolean, p_competitions uuid[], p_players int default 4
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_competitions uuid[];
  v_league uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if is_banned_league_name(v_name) then
    raise exception 'banned name' using errcode = 'FT010';
  end if;
  perform private.check_manager_players(p_players);
  v_competitions := private.manager_chosen_competitions(p_competitions, p_players);
  insert into manager_leagues (name, is_public, owner_id, rules, competition_ids, player_target)
  values (v_name, coalesce(p_public, false), auth.uid(), (select rules from manager_rules),
          v_competitions, p_players)
  returning id into v_league;
  insert into manager_members (league_id, user_id) values (v_league, auth.uid());
  return v_league;
end $$;
revoke execute on function create_manager_league(text, boolean, uuid[], int) from public, anon;
grant execute on function create_manager_league(text, boolean, uuid[], int) to authenticated;

-- The creator changes the players and the competitions while the mercato is not open: players
-- never under the players already in (FT025), at least N − 1 competitions (FT027).
drop function set_manager_competitions(uuid, uuid[]);
create function set_manager_competitions(
  p_league uuid, p_competitions uuid[], p_players int default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league manager_leagues;
  v_players int;
  v_competitions uuid[];
begin
  v_league := private.lock_manager_creator(p_league);
  v_players := coalesce(p_players, v_league.player_target);
  perform private.check_manager_players(v_players);
  if v_players < (select count(*) from manager_members where league_id = p_league) then
    raise exception 'fewer players than already in' using errcode = 'FT025';
  end if;
  v_competitions := private.manager_chosen_competitions(p_competitions, v_players);
  update manager_leagues set competition_ids = v_competitions, player_target = v_players
  where id = p_league;
end $$;
revoke execute on function set_manager_competitions(uuid, uuid[], int) from public, anon;
grant execute on function set_manager_competitions(uuid, uuid[], int) to authenticated;

-- As in #1166: enough competitions for a single round at least.
create or replace function private.manager_season_fits(p_league uuid, p_at timestamptz)
returns boolean
language sql stable security definer set search_path = public as $$
  select private.manager_season_legs(l.player_target,
           private.manager_counted_competitions(l.id, p_at)) is not null
  from manager_leagues l
  where l.id = p_league
$$;

-- As in #644, and the format frozen at the launch.
create or replace function launch_manager_mercato(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  v_league := private.lock_manager_creator(p_league);
  if (select count(*) from manager_members where league_id = p_league) <> v_league.player_target
  then
    raise exception 'players missing' using errcode = 'FT026';
  end if;
  if not private.manager_season_fits(p_league, now()) then
    raise exception 'not enough competitions after the mercato' using errcode = 'FT028';
  end if;
  update manager_leagues
  set mercato_opened_at = now(),
      season_legs = private.manager_season_legs(player_target,
                      private.manager_counted_competitions(id, now()))
  where id = p_league;
end $$;

-- As in #644, and the format frozen at the opening.
create or replace function private.open_manager_mercatos() returns int
language plpgsql security definer set search_path = public as $$
declare v_opened int;
begin
  update manager_leagues l
  set mercato_opened_at = now(),
      season_legs = private.manager_season_legs(l.player_target,
                      private.manager_counted_competitions(l.id, now()))
  where l.mercato_opened_at is null and l.mercato_starts_at <= now()
    and (select count(*) from manager_members m where m.league_id = l.id) = l.player_target
    and private.manager_season_fits(l.id, now());
  get diagnostics v_opened = row_count;
  return v_opened;
end $$;

-- As in #432, in the legs frozen at the launch (a league without, opened before, plays a
-- home-and-away): a single round is the first leg alone.
create or replace function private.schedule_manager_season(p_league uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_closed_at timestamptz;
  v_legs int;
  v_players uuid[];
  v_competitions uuid[];
  v_n int;
  v_m int;
  v_r int;
  v_k int;
  v_back int;
  v_a uuid;
  v_b uuid;
begin
  select mercato_closed_at, coalesce(season_legs, 2) into v_closed_at, v_legs
  from manager_leagues where id = p_league for update;
  if v_closed_at is null or exists (select 1 from manager_matchdays where league_id = p_league) then
    return 0;
  end if;
  select array_agg(user_id order by random()) into v_players
  from manager_members where league_id = p_league;
  v_n := coalesce(array_length(v_players, 1), 0);
  if v_n < 2 or v_n % 2 <> 0 then
    return 0;
  end if;
  select array_agg(id order by first_event_at, name, id) into v_competitions
  from (
    select c.id, c.name,
           private.manager_first_event(c.id) as first_event_at
    from manager_leagues l
    cross join lateral unnest(l.competition_ids) as u(id)
    join competitions c on c.id = u.id
    where l.id = p_league
  ) s
  where first_event_at >= v_closed_at + interval '1 hour';
  v_m := v_n - 1;
  insert into manager_matchdays (league_id, round, competition_id, bonus)
  select p_league, r, v_competitions[r], r > v_legs * v_m
  from generate_series(1, greatest(v_legs * v_m, coalesce(array_length(v_competitions, 1), 0))) r;
  for v_r in 0 .. v_m - 1 loop
    -- The return leg starts from the second matchday of the first leg; the first comes last.
    v_back := v_m + (v_r + v_m - 1) % v_m + 1;
    -- The last player, fixed, meets player r.
    if v_r % 2 = 0 then
      v_a := v_players[v_r + 1];
      v_b := v_players[v_m + 1];
    else
      v_a := v_players[v_m + 1];
      v_b := v_players[v_r + 1];
    end if;
    insert into manager_fixtures (league_id, round, home_id, away_id) values (p_league, v_r + 1, v_a, v_b);
    if v_legs = 2 then
      insert into manager_fixtures (league_id, round, home_id, away_id) values (p_league, v_back, v_b, v_a);
    end if;
    -- The k-th other pair: players r + k and r − k, home and away alternating with k.
    for v_k in 1 .. v_n / 2 - 1 loop
      if v_k % 2 = 1 then
        v_a := v_players[(v_r + v_k) % v_m + 1];
        v_b := v_players[(v_r - v_k + v_m) % v_m + 1];
      else
        v_a := v_players[(v_r - v_k + v_m) % v_m + 1];
        v_b := v_players[(v_r + v_k) % v_m + 1];
      end if;
      insert into manager_fixtures (league_id, round, home_id, away_id) values (p_league, v_r + 1, v_a, v_b);
      if v_legs = 2 then
        insert into manager_fixtures (league_id, round, home_id, away_id) values (p_league, v_back, v_b, v_a);
      end if;
    end loop;
  end loop;
  return v_legs * v_n * v_m / 2;
end $$;

-- As in #619, with the format each public league would play (#2100): its competitions counted as
-- planned and its legs (null: not enough yet).
drop function list_public_manager_leagues();
create function list_public_manager_leagues()
returns table (league_id uuid, name text, member_count bigint, player_target int,
               competition_count int, season_legs int)
language sql stable security definer set search_path = public as $$
  select l.id, l.name, count(m.user_id), l.player_target,
         private.manager_counted_competitions(l.id,
           greatest(coalesce(l.mercato_starts_at, now()), now())),
         private.manager_planned_legs(l.id)
  from manager_leagues l
  left join manager_members m on m.league_id = l.id
  where l.is_public and l.mercato_opened_at is null
    and not is_manager_member(l.id)
  group by l.id, l.name, l.player_target
  having count(m.user_id) < l.player_target
  order by l.name
$$;
revoke execute on function list_public_manager_leagues() from public, anon;
grant execute on function list_public_manager_leagues() to authenticated;

-- As in #781, with the format the league would play (#2100), told before joining: its players,
-- its competitions counted as planned and its legs (null: not enough yet). No row for an
-- unknown code, still counted in league_join_failures.
drop function manager_invite_status(text);
create function manager_invite_status(p_code text)
returns table (status text, player_target int, competition_count int, season_legs int)
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select * into v_league from manager_leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league.id is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return;
  end if;
  status := case
    when is_manager_member(v_league.id) then 'open'
    when v_league.mercato_opened_at is not null then 'mercato_open'
    when (select count(*) from manager_members where league_id = v_league.id)
         >= v_league.player_target then 'full'
    else 'open' end;
  player_target := v_league.player_target;
  competition_count := private.manager_counted_competitions(v_league.id,
    greatest(coalesce(v_league.mercato_starts_at, now()), now()));
  season_legs := private.manager_planned_legs(v_league.id);
  return next;
end $$;
revoke execute on function manager_invite_status(text) from public, anon;
grant execute on function manager_invite_status(text) to authenticated;

drop function private.manager_player_count(int);
