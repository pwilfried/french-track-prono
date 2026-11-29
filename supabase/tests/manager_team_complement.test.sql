-- pgTAP: completing the teams at the close of the mercato (#425, #1030). An incomplete team receives free
-- athletes at random, within its quotas and its credits left, at the reference price, until it
-- reaches the minimum size (#607), its credits are spent or no free athlete fits. Then each team is
-- checked against the minimum quotas. The draw follows setseed().
--   f1 the team reaches the minimum;  f2 the credits run out;
--   f3 no athlete fits, non-compliant; f4 a team at the minimum gets nothing;
--   f5 and f6 the same league twice, with the same seed;
--   f7 one athlete of each sex at most; f8 no woman thrower left, non-compliant.
-- The complement makes a team compliant first (#1165): the minimum of each sex, then of each
-- family, then the size; the cheapest when the credits are tight, for 0 credits when they are
-- short:
--   e1 a team at the minimum size without a woman thrower receives one;
--   e2 a tight budget takes the cheapest; e3 a short budget gives them for 0 credits.
-- Rolled back at the end.
begin;
select plan(31);

-- Only the athletes of this test are in the catalogue.
update athletes set manager_price = null where manager_price is not null;

insert into auth.users (id, email) values
  ('a5c00000-0000-0000-0000-000000000001', 'one@example.test'),
  ('a5c00000-0000-0000-0000-000000000002', 'two@example.test'),
  ('a5c00000-0000-0000-0000-000000000003', 'three@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('a5c00000-0000-0000-0000-000000000001', 'Comp Une', now()),
  ('a5c00000-0000-0000-0000-000000000002', 'Comp Deux', now()),
  ('a5c00000-0000-0000-0000-000000000003', 'Comp Trois', now());

create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('a5c00000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.league(p_n int) returns uuid language sql immutable as $$
  select ('a5c00000-0000-0000-0000-0000000000f' || p_n)::uuid
$$;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('a5c00000-0000-0000-0000-00000000000' || p_n)::uuid
$$;

insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.athlete(n), 'comp-' || n, 'Comp Athlete ' || n, 'FRA', sex, price
from (values (1, 'F', 10), (2, 'F', 10), (3, 'F', 10), (4, 'M', 10),
             (5, 'F', 20), (6, 'F', 20), (7, 'M', 50), (8, 'F', 5)) as t(n, sex, price);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), discipline, true
from (values (1, '100 m'), (2, '200 m'), (3, '400 m'), (4, '100 m'), (5, '800 m'),
             (6, '1500 m'), (7, 'Lancer du poids'), (8, 'Saut en longueur')) as t(n, discipline);

-- Sprinters (hurdlers too): at least 1, up to 2 of each sex; distance: up to 2 of each sex;
-- throwers: up to 1 of each sex. No quota for jumps: athlete 8 is never given.
create function pg_temp.rules(p_budget int, p_size int) returns jsonb language sql immutable as $$
  select jsonb_build_object('budget', p_budget, 'minTeamSize', p_size,
    'rounds', '{"firstHours": 48, "longRounds": 2, "nextHours": 24}'::jsonb,
    'closeModes', '["last_bidder"]'::jsonb,
    'quotas', '[{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 2},
                {"family": "distance", "min": 0, "minPerSex": 0, "maxPerSex": 2},
                {"family": "throws", "min": 0, "minPerSex": 0, "maxPerSex": 1}]'::jsonb)
$$;
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at)
select pg_temp.league(n), 'Complement ' || n, pg_temp.player(1), rules, now() - interval '1 hour'
from (values (1, pg_temp.rules(100, 4)),
             (2, pg_temp.rules(30, 12)),
             (3, pg_temp.rules(100, 12)
                 || '{"quotas": [{"family": "distance", "min": 3, "minPerSex": 0, "maxPerSex": 3}]}'),
             (4, pg_temp.rules(100, 1)),
             (5, pg_temp.rules(100, 3)),
             (6, pg_temp.rules(100, 3)),
             (7, pg_temp.rules(100, 12)
                 || '{"quotas": [{"family": "sprint", "min": 1, "minPerSex": 1, "maxPerSex": 1}]}'),
             (8, pg_temp.rules(100, 12)
                 || '{"quotas": [{"family": "throws", "min": 1, "minPerSex": 1, "maxPerSex": 1}]}'))
  as t(n, rules);
insert into manager_members (league_id, user_id)
select pg_temp.league(l), pg_temp.player(p)
from (values (1, 1), (2, 1), (3, 1), (4, 1), (5, 1), (5, 2), (5, 3), (6, 1), (6, 2), (6, 3),
             (7, 1), (8, 1))
  as t(l, p);
-- In f1, f4 and f7, one already won athlete 1 in round 1.
insert into manager_rounds (league_id, round, ends_at)
values (pg_temp.league(1), 1, now()), (pg_temp.league(4), 1, now()),
       (pg_temp.league(7), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
values (pg_temp.league(1), pg_temp.athlete(1), pg_temp.player(1), 10, 1),
       (pg_temp.league(4), pg_temp.athlete(1), pg_temp.player(1), 10, 1),
       (pg_temp.league(7), pg_temp.athlete(1), pg_temp.player(1), 10, 1);

create function pg_temp.team(p_league int, p_player int) returns setof uuid language sql as $$
  select athlete_id from manager_awards
  where league_id = pg_temp.league(p_league) and user_id = pg_temp.player(p_player)
$$;
create function pg_temp.compliant(p_league int, p_player int) returns boolean language sql as $$
  select team_compliant from manager_members
  where league_id = pg_temp.league(p_league) and user_id = pg_temp.player(p_player)
$$;

select is(pg_temp.compliant(1, 1), null, 'a team is neither valid nor non-compliant before the close');

-- 1. The team reaches the minimum, and the complement stops there (#607): athletes that fit and
-- credits are left.
select setseed(0.1);
select private.finish_manager_mercato(pg_temp.league(1));
select is((select count(*)::int from pg_temp.team(1, 1)), 4,
  'an incomplete team is completed up to the minimum size of a team');
update manager_leagues set rules = rules || '{"minTeamSize": 12, "budget": 1000}'
where id = pg_temp.league(1);
select ok(exists (select 1 from private.manager_complement_candidates(pg_temp.league(1),
                                                                      pg_temp.player(1))),
  'and no further, though free athletes still fit the quotas');
update manager_leagues set rules = pg_temp.rules(100, 4) where id = pg_temp.league(1);
select ok(not exists (
    select 1
    from jsonb_array_elements(pg_temp.rules(100, 4) -> 'quotas') q
    cross join (values ('F'), ('M')) s(sex)
    where (select count(*) from private.manager_team(pg_temp.league(1), pg_temp.player(1)) t
           where t.sex = s.sex and private.manager_family(t.family) = q ->> 'family')
          > (q ->> 'maxPerSex')::int),
  'within the maximum of each quota');
select ok(pg_temp.athlete(8) not in (select pg_temp.team(1, 1)),
  'never in a family without a quota');
select is((select count(*)::int from manager_awards w join athletes a on a.id = w.athlete_id
           where w.league_id = pg_temp.league(1) and w.amount <> a.manager_price), 0,
  'each athlete given costs their reference price');
select is((select array_agg(distinct round) from manager_awards
           where league_id = pg_temp.league(1) and athlete_id <> pg_temp.athlete(1)), array[2],
  'the athletes given make a last round');
select is(pg_temp.compliant(1, 1), true, 'a team within the minimum quotas is valid');

-- 2. The credits run out.
select private.finish_manager_mercato(pg_temp.league(2));
select ok(private.manager_spent(pg_temp.league(2), pg_temp.player(1)) between 10 and 30,
  'athletes are given within the credits left');
select ok(not exists (select 1 from private.manager_complement_pick(pg_temp.league(2),
                                                                    pg_temp.player(1), 0.5)),
  'until no free athlete is affordable');

-- 3. No athlete fits: the team stays incomplete and is non-compliant.
select private.finish_manager_mercato(pg_temp.league(3));
select set_eq($$select pg_temp.team(3, 1)$$,
  array[pg_temp.athlete(5), pg_temp.athlete(6)],
  'every free athlete that fits a quota is given');
select is(pg_temp.compliant(3, 1), false, 'a team under a minimum quota is non-compliant');

-- 4. A team at the minimum gets nothing, and no round is added.
select private.finish_manager_mercato(pg_temp.league(4));
select set_eq($$select pg_temp.team(4, 1)$$, array[pg_temp.athlete(1)],
  'a team at the minimum size gets no athlete');
select is((select count(*)::int from manager_rounds where league_id = pg_temp.league(4)), 1,
  'and the close adds no round when nobody is given an athlete');
select ok((select mercato_closed_at is not null from manager_leagues
           where id = pg_temp.league(4)), 'the mercato is closed');

-- 5. The same league twice with the same seed: the same draw.
select setseed(0.42);
select private.finish_manager_mercato(pg_temp.league(5));
select setseed(0.42);
select private.finish_manager_mercato(pg_temp.league(6));
select results_eq(
  $$select user_id, athlete_id from manager_awards where league_id = pg_temp.league(5)
    order by user_id, athlete_id$$,
  $$select user_id, athlete_id from manager_awards where league_id = pg_temp.league(6)
    order by user_id, athlete_id$$,
  'the same seed gives the same athletes to the same teams');
select is((select count(*)::int from manager_awards where league_id = pg_temp.league(5)), 7,
  'the free athletes that fit are shared out');
select ok(not exists (select 1 from manager_members
                      where league_id = pg_temp.league(5) and team_compliant is null),
  'every team is checked at the close');

-- 7. One sprinter of each sex at most: the man is given, no second woman.
select private.finish_manager_mercato(pg_temp.league(7));
select set_eq($$select pg_temp.team(7, 1)$$, array[pg_temp.athlete(1), pg_temp.athlete(4)],
  'a sex at its maximum in a family takes nobody more');
select is(pg_temp.compliant(7, 1), true, 'a woman and a man sprinter make the family valid');

-- 8. A thrower of each sex wanted, only a man is free: non-compliant.
select private.finish_manager_mercato(pg_temp.league(8));
select set_eq($$select pg_temp.team(8, 1)$$, array[pg_temp.athlete(7)],
  'the man thrower is given');
select is(pg_temp.compliant(8, 1), false, 'a team without a woman thrower is non-compliant');

-- The complement makes the teams compliant (#1165). Throwers join the catalogue now: a woman at
-- 30 and 40 credits, a man at 20 (and athlete 7, a man at 50).
create function pg_temp.thrower(p_n int) returns uuid language sql immutable as $$
  select ('a5c00000-0000-0000-0000-0000000000b' || p_n)::uuid
$$;
create function pg_temp.league2(p_n int) returns uuid language sql immutable as $$
  select ('a5c00000-0000-0000-0000-0000000000e' || p_n)::uuid
$$;
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.thrower(n), 'comp-thrower-' || n, 'Comp Thrower ' || n, 'FRA', sex, price
from (values (1, 'F', 30), (2, 'F', 40), (3, 'M', 20)) as t(n, sex, price);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.thrower(n), 'Lancer du poids', true from generate_series(1, 3) n;

-- A thrower of each sex wanted, two in all.
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at)
select pg_temp.league2(n), 'Compliant ' || n, pg_temp.player(1),
       pg_temp.rules(budget, size)
       || '{"quotas": [{"family": "throws", "min": 2, "minPerSex": 1, "maxPerSex": 1}]}',
       now() - interval '1 hour'
from (values (1, 100, 1), (2, 50, 2), (3, 10, 2)) as t(n, budget, size);
insert into manager_members (league_id, user_id)
select pg_temp.league2(n), pg_temp.player(1) from generate_series(1, 3) n;
create function pg_temp.team2(p_league int) returns setof uuid language sql as $$
  select athlete_id from manager_awards
  where league_id = pg_temp.league2(p_league) and user_id = pg_temp.player(1)
$$;
create function pg_temp.compliant2(p_league int) returns boolean language sql as $$
  select team_compliant from manager_members
  where league_id = pg_temp.league2(p_league) and user_id = pg_temp.player(1)
$$;

-- e1. At the minimum size with a man thrower, but no woman: a woman thrower is given.
insert into manager_rounds (league_id, round, ends_at) values (pg_temp.league2(1), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
values (pg_temp.league2(1), pg_temp.athlete(7), pg_temp.player(1), 50, 1);
select private.finish_manager_mercato(pg_temp.league2(1));
select is((select count(*)::int from pg_temp.team2(1)), 2,
  'a team at the minimum size but non-compliant receives what it misses');
select ok((select bool_and(a.gender = 'F') from pg_temp.team2(1) t(id)
           join athletes a on a.id = t.id where t.id <> pg_temp.athlete(7)),
  'a team without a woman thrower receives a woman thrower');
select is(pg_temp.compliant2(1), true, 'and it is compliant');

-- e2. 50 credits for two throwers: the draw keeps 20 for the cheapest after the first one, so
-- the woman at 30 and the man at 20, whatever the seed.
select setseed(0.9);
select private.finish_manager_mercato(pg_temp.league2(2));
select set_eq($$select pg_temp.team2(2)$$, array[pg_temp.thrower(1), pg_temp.thrower(3)],
  'a tight budget takes the cheapest athletes that fill the gap');
select is(private.manager_spent(pg_temp.league2(2), pg_temp.player(1)), 50,
  'at their reference price, within the budget');
select is(pg_temp.compliant2(2), true, 'the team is compliant');

-- e3. 10 credits: even the cheapest costs more, they are given for 0 credits.
select private.finish_manager_mercato(pg_temp.league2(3));
select set_eq($$select pg_temp.team2(3)$$, array[pg_temp.thrower(1), pg_temp.thrower(3)],
  'a short budget still gives the cheapest that fill the gap');
select is((select array_agg(distinct amount) from manager_awards
           where league_id = pg_temp.league2(3)), array[0],
  'for 0 credits');
select is(pg_temp.compliant2(3), true, 'so that the team is compliant at the start of the season');

select * from finish();
rollback;
