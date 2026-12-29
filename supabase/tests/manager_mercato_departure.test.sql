-- pgTAP: a participant leaves a Manager league during its mercato (#2955), their account deleted or
-- removed by an admin. As during the season (#2954), they leave an empty team: once the mercato
-- closes, the season starts with as many teams as at the launch. Rolled back at the end.
begin;
select plan(18);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a2955a29-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2955000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.l(n int) returns uuid language sql immutable as $$
  select ('12955000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'session_id', pg_temp.p(n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.c(int), pg_temp.l(int), pg_temp.act_as(int)
  to authenticated;
create function pg_temp.empty_teams(p_league int) returns int language sql as $$
  select empty_teams from manager_leagues where id = pg_temp.l(p_league)
$$;
-- The teams of the schedule: those of a participant, then the empty ones.
create function pg_temp.teams(p_league int) returns int[] language sql as $$
  select array[count(m.user_id)::int, (count(*) - count(m.user_id))::int]
  from (select home_id as id from manager_fixtures where league_id = pg_temp.l(p_league)
        union select away_id from manager_fixtures where league_id = pg_temp.l(p_league)) t
  left join manager_members m on m.league_id = pg_temp.l(p_league) and m.user_id = t.id
$$;

-- 1 to 4 play, 1 is the creator; 5 is an admin; 6 is not in the league.
insert into auth.users (id, email)
select pg_temp.p(n), 'mercato-left-' || n || '@example.test' from generate_series(1, 6) n;
insert into auth.sessions (id, user_id) values (pg_temp.p(4), pg_temp.p(4));
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Mercato ' || n, now(), n = 5 from generate_series(1, 6) n;

insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'mercato-left-c' || n, 'Mercato journee ' || n, current_date + 10 * n,
       current_date + 10 * n
from generate_series(1, 7) n;

-- 1 and 2: mercato open, a home-and-away. 3: mercato not open yet.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, season_legs,
                             mercato_opened_at)
select pg_temp.l(n), 'Mercato Ligue ' || n, pg_temp.p(1), public_manager_rules(),
       (select array_agg(pg_temp.c(k)) from generate_series(1, 7) k),
       case when n < 3 then 2 end, case when n < 3 then now() - interval '1 day' end
from generate_series(1, 3) n;
insert into manager_members (league_id, user_id)
select pg_temp.l(l), pg_temp.p(n) from generate_series(1, 3) l, generate_series(1, 4) n;

select pg_temp.act_as(3);
set local role authenticated;
select lives_ok($$select leave_manager_league(pg_temp.l(3))$$, 'before the mercato, a player leaves');
select throws_ok($$update manager_leagues set empty_teams = 2 where id = pg_temp.l(1)$$, '42501',
  null, 'a participant does not change the empty teams');
reset role;
select is(pg_temp.empty_teams(3), 0, 'a place left before the mercato is free, not empty');

-- 4 deletes their account during round 1.
select pg_temp.act_as(4);
set local role authenticated;
select lives_ok($$select delete_my_account()$$, 'a participant deletes their account');
reset role;
select is(pg_temp.empty_teams(1), 1, 'their place in the open mercato is an empty team');

select lives_ok($$select private.finish_manager_mercato(pg_temp.l(1))$$, 'the mercato closes');
select is(pg_temp.teams(1), array[3, 1], 'the season starts with 4 teams, one of them empty');
select is((select count(distinct round)::int from manager_fixtures where league_id = pg_temp.l(1)),
  6, 'over the 6 matchdays of the format frozen at the launch');
select is((select array_agg(n order by n) from (
             select count(*)::int as n from manager_fixtures f
             join manager_members m on m.league_id = f.league_id
                                   and m.user_id in (f.home_id, f.away_id)
             where f.league_id = pg_temp.l(1) group by m.user_id) d),
  array[6, 6, 6], 'nobody has a matchday off');
select is((select count(*)::int from manager_matchdays where league_id = pg_temp.l(1) and bonus),
  1, 'the competition left over is still a bonus matchday');
select is((select count(*)::int from manager_fixtures where pg_temp.p(4) in (home_id, away_id)), 0,
  'the schedule does not carry the id of the account');

-- A player who takes over a place leaves no empty team (#1984).
update manager_members set user_id = pg_temp.p(6)
where league_id = pg_temp.l(2) and user_id = pg_temp.p(2);
select is(pg_temp.empty_teams(2), 1, 'a place taken over is not empty');

-- An admin removes another one of league 2: two teams are empty.
select pg_temp.act_as(5);
set local role authenticated;
select lives_ok($$select admin_remove_manager_member(pg_temp.l(2), pg_temp.p(3))$$,
  'an admin removes a participant during the mercato');
reset role;
select is(pg_temp.empty_teams(2), 2, 'their place is an empty team too');
update manager_leagues set mercato_closed_at = now() where id = pg_temp.l(2);
select is(pg_temp.teams(2), array[2, 2], 'the season starts with 4 teams, two of them empty');

-- During the season: the place is empty in the schedule and counted once.
select pg_temp.act_as(5);
set local role authenticated;
select lives_ok($$select admin_remove_manager_member(pg_temp.l(1), pg_temp.p(3))$$,
  'an admin removes a participant during the season');
reset role;
select is(pg_temp.empty_teams(1), 2, 'a place left during the season is counted too');
select is(pg_temp.teams(1), array[2, 2], 'the schedule keeps its 4 teams');

select * from finish();
rollback;
