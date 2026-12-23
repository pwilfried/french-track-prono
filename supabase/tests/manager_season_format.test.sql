-- pgTAP: the format of a Manager league (#2100). With N players and J matchdays: a home-and-away
-- once J ≥ 2 × (N − 1), a single round once N − 1 ≤ J < 2 × (N − 1), nothing under N − 1; the
-- same cases as src/domain/manager-league.test.ts. A single round meets each pair once, home and
-- away within 1; a league opened before keeps its home-and-away. The format a league would play
-- is told before joining (public list, invite) and follows a competition removed before the
-- launch. Rolled back at the end.
begin;
select plan(13);

-- The table of the issue and the cases around both thresholds, as in the domain.
select results_eq(
  $$select private.manager_season_legs(n, j)
    from (values (4, 9), (6, 9), (8, 9), (10, 9),
                 (4, 3), (4, 5), (4, 6), (6, 5), (6, 10), (8, 7), (8, 13), (8, 14),
                 (10, 17), (10, 18)) v(n, j)$$,
  $$values (2), (1), (1), (1), (1), (1), (2), (1), (2), (1), (1), (2), (1), (2)$$,
  'the legs follow the thresholds of the domain');
select results_eq(
  $$select private.manager_season_legs(n, j)
    from (values (4, 2), (6, 4), (8, 6), (10, 8), (5, 30), (12, 30)) v(n, j)$$,
  $$values (null::int), (null), (null), (null), (null), (null)$$,
  'under N − 1 competitions, or a number of players not offered, no season');

insert into auth.users (id, email)
select ('a2100a21-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'f' || n || '@example.test'
from generate_series(1, 9) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a2100a21-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Format ' || n, now()
from generate_series(1, 9) n;
create function pg_temp.player(p_n int) returns uuid language sql as $$
  select ('a2100a21-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
grant execute on function pg_temp.player(int) to authenticated;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;

-- Seven competitions far ahead, eligible.
insert into competitions (slug, name, starts_on, ends_on, status)
select 'fmt-' || n, 'Format ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n,
       'upcoming'::event_status
from generate_series(1, 7) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'fmt-%';
create function pg_temp.season(p_count int) returns uuid[] language sql stable as $$
  select array_agg(id order by starts_on) from (
    select id, starts_on from competitions where slug like 'fmt-%'
    order by starts_on limit p_count) s
$$;
grant execute on function pg_temp.season(int) to authenticated;

-- A single round of 6 players over 7 competitions: 5 duel matchdays, then 2 bonus ones.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, player_target,
                             mercato_opened_at, season_legs)
values ('1a210000-0000-0000-0000-000000000001', 'Aller Simple', pg_temp.player(1), '{}',
        pg_temp.season(7), 6, now() - interval '3 days', 1),
       ('1a210000-0000-0000-0000-000000000002', 'Lancee Avant', pg_temp.player(1), '{}',
        pg_temp.season(7), 4, now() - interval '3 days', null);
insert into manager_members (league_id, user_id)
select '1a210000-0000-0000-0000-000000000001', pg_temp.player(n) from generate_series(1, 6) n;
insert into manager_members (league_id, user_id)
select '1a210000-0000-0000-0000-000000000002', pg_temp.player(n) from generate_series(1, 4) n;
select setseed(0.21);
update manager_leagues set mercato_closed_at = now()
where id in ('1a210000-0000-0000-0000-000000000001', '1a210000-0000-0000-0000-000000000002');

create temp view t_single as
select * from manager_fixtures where league_id = '1a210000-0000-0000-0000-000000000001';
select is((select count(*)::int from t_single), 15,
  'a single round of 6 players plays 15 head-to-heads');
select is(
  (select count(distinct least(home_id::text, away_id::text) || greatest(home_id::text, away_id::text))::int
   from t_single), 15, 'each pair meets once');
select is((select count(distinct round)::int from t_single), 5, 'over 6 − 1 = 5 matchdays');
select is(
  (select max(abs(2 * homes - 5)) from (
     select p.user_id, (select count(*) from t_single f where f.home_id = p.user_id)::int as homes
     from manager_members p where p.league_id = '1a210000-0000-0000-0000-000000000001') h),
  1, 'home and away within 1 of each other');
select results_eq(
  $$select round, bonus from manager_matchdays
    where league_id = '1a210000-0000-0000-0000-000000000001' order by round$$,
  $$values (1, false), (2, false), (3, false), (4, false), (5, false), (6, true), (7, true)$$,
  'the 2 competitions left are bonus matchdays');
select is(
  (select count(distinct round)::int from manager_fixtures
   where league_id = '1a210000-0000-0000-0000-000000000002'), 6,
  'a league opened before #2100 keeps its home-and-away');

-- Before the launch: a competition removed makes a single round, told before joining.
set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Ligue Format', true, pg_temp.season(6), 4);
reset role;
create temp table t_league as select id, invite_code from manager_leagues where name = 'Ligue Format';
grant select on t_league to authenticated;
select is(private.manager_planned_legs((select id from t_league)), 2,
  '4 players over 6 competitions: a home-and-away');
set local role authenticated;
select set_manager_competitions((select id from t_league), pg_temp.season(5));
reset role;
select is(private.manager_planned_legs((select id from t_league)), 1,
  'a competition removed before the launch makes a single round');
set local role authenticated;
select pg_temp.as_player(9);
select results_eq(
  $$select status, player_target, competition_count, season_legs
    from manager_invite_status((select invite_code from t_league))$$,
  $$values ('open'::text, 4, 5, 1)$$,
  'the invite tells the format before joining');
select results_eq(
  $$select player_target, competition_count, season_legs
    from list_public_manager_leagues() where name = 'Ligue Format'$$,
  $$values (4, 5, 1)$$,
  'the public list tells the format before joining');
select throws_ok($$select private.manager_planned_legs((select id from t_league))$$, '42501', null,
  'a player does not call the private functions');

select * from finish();
rollback;
