-- #2955: a participant who leaves a Manager league during its mercato (account deleted, or removed
-- by an admin) leaves an empty team, as during the season (#2954). The season used to be drawn from
-- the participants left, an odd number, so it never started. It is now drawn with the empty teams
-- too: as many teams as at the launch, for which the format was frozen.

-- How many participants left since the mercato opened: the teams nobody holds. Read by the
-- participants with the league, written by private.follow_manager_member() only.
alter table manager_leagues
  add column empty_teams int not null default 0 check (empty_teams >= 0);

-- As in force, the empty team counted once the mercato is open (before, the place is free again).
CREATE OR REPLACE FUNCTION private.follow_manager_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'UPDATE' then
    perform private.move_manager_place(old.league_id, old.user_id, new.user_id);
  -- A league being deleted takes everything with it.
  elsif exists (select 1 from manager_leagues where id = old.league_id) then
    delete from manager_scores
    where league_id = old.league_id and user_id = old.user_id and not complete;
    perform private.move_manager_place(old.league_id, old.user_id, gen_random_uuid());
    update manager_leagues set empty_teams = empty_teams + 1
    where id = old.league_id and mercato_opened_at is not null;
  end if;
  return null;
end $function$;

-- As in force, with the empty teams among those drawn.
CREATE OR REPLACE FUNCTION private.schedule_manager_season(p_league uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_closed_at timestamptz;
  v_empty int;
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
  select mercato_closed_at, coalesce(season_legs, 2), empty_teams
  into v_closed_at, v_legs, v_empty
  from manager_leagues where id = p_league for update;
  if v_closed_at is null or exists (select 1 from manager_matchdays where league_id = p_league) then
    return 0;
  end if;
  -- The empty teams have ids of their own, as those of private.follow_manager_member().
  select array_agg(id order by random()) into v_players
  from (select user_id as id from manager_members where league_id = p_league
        union all select gen_random_uuid() from generate_series(1, v_empty)) t;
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
end $function$;

-- The departures so far: the empty teams of the schedule, else the players missing since the launch
-- (a mercato opens with every player only).
update manager_leagues l
set empty_teams = case
  when exists (select 1 from manager_matchdays d where d.league_id = l.id)
    then (select count(*) from private.manager_players(l.id) p where p.joined_at is null)
  else greatest(0, l.player_target - (select count(*) from manager_members m
                                      where m.league_id = l.id)) end
where l.mercato_opened_at is not null;

-- The leagues whose season never started: it starts now, over the competitions still to come.
do $$
declare v_league uuid;
begin
  for v_league in
    select l.id from manager_leagues l
    where l.mercato_closed_at is not null
      and not exists (select 1 from manager_matchdays d where d.league_id = l.id)
    order by l.id
  loop
    update manager_leagues set mercato_closed_at = now() where id = v_league;
    perform private.schedule_manager_season(v_league);
  end loop;
end $$;
