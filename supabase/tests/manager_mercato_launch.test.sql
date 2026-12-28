-- pgTAP: the competitions and the mercato of a Manager league (#619, #644, #2100). The creator
-- chooses the number of players (4, 6, 8 or 10) and at least N − 1 available competitions
-- (eligible, their first event to come, #2818); never fewer players than already in. Only the creator sets the
-- competitions and the mercato, and launches it; launch only once the target is reached and
-- enough competitions start at least 1 hour after the planned end of the mercato; the job opens
-- the mercato at its time on the same conditions; nobody joins once it is open. Rolled back.
begin;
select plan(54);

insert into auth.users (id, email)
select ('a619a619-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'l' || n || '@example.test'
from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a619a619-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Lanceur ' || n, now()
from generate_series(1, 7) n;

-- Ten season competitions, far ahead, eligible; one tomorrow; one over and one under way, both
-- still « upcoming » as nothing moves this status (#2818); one not eligible. Days in Paris time.
insert into competitions (slug, name, starts_on, ends_on, status)
select 'tap-season-' || n, 'Saison ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n,
       'upcoming'::event_status
from generate_series(1, 10) n
union all select 'tap-soon', 'Demain', d + 1, d + 1, 'upcoming'
          from (select (now() at time zone 'Europe/Paris')::date as d) today
union all select 'tap-over', 'Passee', current_date - 6, current_date - 5, 'upcoming'
union all select 'tap-under-way', 'En cours', current_date - 1, current_date + 2, 'upcoming'
union all select 'tap-other', 'Pas eligible', current_date + 30, current_date + 30, 'upcoming';
insert into manager_competitions (competition_id)
select id from competitions where slug like 'tap-season-%' or slug in ('tap-soon', 'tap-over', 'tap-under-way');
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, e.slug, '100 m', 'M', e.at, e.at
from (values ('tap-over', 'tap-over-1', now() - interval '5 days'),
             ('tap-under-way', 'tap-under-way-1', now() - interval '1 minute'),
             ('tap-under-way', 'tap-under-way-2', now() + interval '1 day')) as e(competition, slug, at)
join competitions c on c.slug = e.competition;
create function pg_temp.season(p_count int) returns uuid[] language sql stable as $$
  select array_agg(id order by starts_on) from (
    select id, starts_on from competitions where slug like 'tap-season-%'
    order by starts_on limit p_count) s
$$;
grant execute on function pg_temp.season(int) to authenticated;
create function pg_temp.comp(p_slug text) returns uuid language sql stable as $$
  select id from competitions where slug = p_slug
$$;
grant execute on function pg_temp.comp(text) to authenticated;

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'a619a619-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;

set local role authenticated;
select pg_temp.as_player(1);
-- The competitions available: eligible and not started, first one first.
select is((select array_agg(competition_id) from list_manager_available_competitions()),
  array[pg_temp.comp('tap-soon')] || pg_temp.season(10),
  'the competitions available are the eligible ones not started, first one first');
select throws_ok($$select create_manager_league('Trop Courte', false, pg_temp.season(4), 6)$$,
  'FT027', null, 'a league of 6 players over 4 competitions is refused');
select throws_ok($$select create_manager_league('Impaire', false, pg_temp.season(10), 5)$$,
  'FT025', null, 'a league of 5 players is refused');
select throws_ok($$select create_manager_league('Trop Grande', false, pg_temp.season(10), 12)$$,
  'FT025', null, 'a league of 12 players is refused');
select throws_ok(
  $$select create_manager_league('Passee', false, pg_temp.season(5) || pg_temp.comp('tap-over'))$$,
  'FT027', null, 'a competition already over is refused, although still upcoming');
select throws_ok(
  $$select create_manager_league('En Cours', false, pg_temp.season(5) || pg_temp.comp('tap-under-way'))$$,
  'FT027', null, 'a competition under way is refused, although events are still to come');
select throws_ok(
  $$select create_manager_league('Autre', false, pg_temp.season(5) || pg_temp.comp('tap-other'))$$,
  'FT027', null, 'a competition that is not eligible is refused');
select throws_ok(
  $$select create_manager_league('Double', false, pg_temp.season(2) || pg_temp.season(1))$$,
  'FT027', null, 'a competition chosen twice counts once: 2 distinct competitions are too few for 4 players');

select create_manager_league('Ligue Lancee', false, pg_temp.season(10), 6);
select create_manager_league('Ligue Programmee', false, pg_temp.season(3));
select create_manager_league('Ligue Pressee', false,
  pg_temp.season(2) || pg_temp.comp('tap-soon'), 4);
reset role;
create temp table t_leagues as select id, name, invite_code from manager_leagues
where name in ('Ligue Lancee', 'Ligue Programmee', 'Ligue Pressee');
grant select on t_leagues to authenticated;
create function pg_temp.league(p_name text) returns uuid language sql as $$
  select id from t_leagues where name = p_name
$$;
grant execute on function pg_temp.league(text) to authenticated;
create function pg_temp.enter(p_n int, p_name text) returns uuid language sql as $$
  select pg_temp.as_player(p_n);
  select join_manager_league((select invite_code from t_leagues where name = p_name));
$$;
grant execute on function pg_temp.enter(int, text) to authenticated;
create function pg_temp.target(p_name text) returns int language sql as $$
  select player_target from manager_leagues where id = pg_temp.league(p_name)
$$;

select is(pg_temp.target('Ligue Lancee'), 6, 'the creator chose 6 players');
select is(pg_temp.target('Ligue Programmee'), 4, '4 players by default, over 3 competitions');
select is((select competition_ids from manager_leagues where id = pg_temp.league('Ligue Pressee')),
  array[pg_temp.comp('tap-soon')] || pg_temp.season(2),
  'the competitions of a league are kept first one first');
select is((select round_mode from manager_leagues where id = pg_temp.league('Ligue Lancee')), 'auto',
  'its rounds follow French Track rules by default');

set local role authenticated;
-- The players and the competitions: changed by the creator only.
select pg_temp.as_player(1);
select lives_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(6), 4)$$,
  'the creator keeps 6 competitions for 4 players');
reset role;
select is(pg_temp.target('Ligue Lancee'), 4, 'the league now waits for 4 players');
set local role authenticated;
select lives_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(10), 6)$$,
  'the creator goes back to 6 players over 10 competitions');
reset role;
select is(pg_temp.target('Ligue Lancee'), 6, 'the league waits for 6 players again');
set local role authenticated;
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(4))$$,
  'FT027', null, 'fewer than N − 1 competitions are refused');

-- The rounds.
select throws_ok(
  $$select set_manager_mercato(pg_temp.league('Ligue Lancee'), null, 'custom', 36, 24)$$,
  '22023', null, 'a round of 36 hours is refused');
select lives_ok(
  $$select set_manager_mercato(pg_temp.league('Ligue Lancee'), null, 'custom', 48, 12)$$,
  'the creator asks for a first round of 48 hours then 12 hours');
select is((select rules -> 'rounds' from manager_leagues where id = pg_temp.league('Ligue Lancee')),
  '{"firstHours": 48, "longRounds": 1, "nextHours": 12}'::jsonb,
  'the custom rounds become the rounds of the league');

select pg_temp.enter(2, 'Ligue Lancee');
select pg_temp.enter(3, 'Ligue Lancee');
select pg_temp.enter(4, 'Ligue Lancee');
select pg_temp.enter(5, 'Ligue Lancee');
select pg_temp.as_player(2);
select throws_ok($$select set_manager_mercato(pg_temp.league('Ligue Lancee'), null, 'auto')$$,
  '42501', null, 'another participant does not set the mercato');
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(6))$$,
  '42501', null, 'another participant does not choose the competitions');
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(10), 10)$$,
  '42501', null, 'another participant does not change the number of players');
select throws_ok($$select launch_manager_mercato(pg_temp.league('Ligue Lancee'))$$,
  '42501', null, 'another participant does not launch it');

select pg_temp.as_player(1);
select throws_ok($$select launch_manager_mercato(pg_temp.league('Ligue Lancee'))$$,
  'FT026', null, 'the creator does not launch with 5 players out of 6');
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(10), 4)$$,
  'FT025', null, 'the players never go under the players already in');
select lives_ok($$select set_manager_mercato(pg_temp.league('Ligue Lancee'), null, 'auto')$$,
  'back to the French Track rounds');
select is((select rules -> 'rounds' from manager_leagues where id = pg_temp.league('Ligue Lancee')),
  (select rules -> 'rounds' from manager_rules), 'the league takes the rounds of French Track');

select pg_temp.enter(6, 'Ligue Lancee');
select throws_ok($$select pg_temp.enter(7, 'Ligue Lancee')$$, '54000', null,
  'a league is full at its target');
select pg_temp.as_player(1);
select lives_ok($$select launch_manager_mercato(pg_temp.league('Ligue Lancee'))$$,
  'the creator launches the mercato once the 6 players are in');
reset role;
select is((select round from private.manager_open_round(pg_temp.league('Ligue Lancee'))), 1,
  'round 1 is open');
set local role authenticated;
select throws_ok($$select set_manager_mercato(pg_temp.league('Ligue Lancee'), null, 'auto')$$,
  'FT015', null, 'the mercato is not set again once open');
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Lancee'), pg_temp.season(10), 8)$$,
  'FT015', null, 'the number of players does not change once the mercato is open');
reset role;
select is((select season_legs from manager_leagues where id = pg_temp.league('Ligue Lancee')),
  2::smallint, 'launched with 6 players over 10 competitions: a home-and-away, frozen');
set local role authenticated;

-- A competition tomorrow does not count: the mercato ends after it.
select pg_temp.enter(2, 'Ligue Pressee');
select pg_temp.enter(3, 'Ligue Pressee');
select pg_temp.enter(4, 'Ligue Pressee');
select pg_temp.as_player(1);
select throws_ok($$select launch_manager_mercato(pg_temp.league('Ligue Pressee'))$$,
  'FT028', null, 'no launch while too few competitions start after the mercato');

-- The job opens a mercato at its time if and only if the target is reached and enough
-- competitions start after it.
select set_manager_mercato(pg_temp.league('Ligue Pressee'), now() - interval '1 minute', 'auto');
select set_manager_mercato(pg_temp.league('Ligue Programmee'), now() - interval '1 minute', 'auto');
select pg_temp.enter(2, 'Ligue Programmee');
select pg_temp.enter(3, 'Ligue Programmee');
reset role;
select private.close_manager_rounds();
select is((select mercato_opened_at from manager_leagues where id = pg_temp.league('Ligue Programmee')),
  null, 'past its time, the mercato waits while a player is missing');
select is((select mercato_opened_at from manager_leagues where id = pg_temp.league('Ligue Pressee')),
  null, 'past its time, the mercato waits while too few competitions start after it');
set local role authenticated;
select pg_temp.enter(4, 'Ligue Programmee');
reset role;
select private.close_manager_rounds();
select isnt((select mercato_opened_at from manager_leagues where id = pg_temp.league('Ligue Programmee')),
  null, 'the job opens it once the 4 players are in');
set local role authenticated;
select throws_ok($$select pg_temp.enter(7, 'Ligue Programmee')$$, 'FT015', null,
  'nobody joins once the mercato is open');

-- A league already automatic keeps the durations it was created with (#2627), as its page tells
-- them: neither new general rules nor a save of the start change them.
reset role;
update manager_rules set rules = jsonb_set(rules, '{rounds}',
  '{"firstHours": 48, "longRounds": 1, "nextHours": 24}');
set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Ligue Gardee', false, pg_temp.season(6), 4);
reset role;
insert into t_leagues select id, name, invite_code from manager_leagues where name = 'Ligue Gardee';
create function pg_temp.rounds(p_name text) returns jsonb language sql as $$
  select rules -> 'rounds' from manager_leagues where id = pg_temp.league(p_name)
$$;
update manager_rules set rules = jsonb_set(rules, '{rounds}',
  '{"firstHours": 12, "longRounds": 1, "nextHours": 6}');
set local role authenticated;
select lives_ok(
  $$select set_manager_mercato(pg_temp.league('Ligue Gardee'), now() + interval '1 day', 'auto')$$,
  'the creator only sets the start of an automatic league');
reset role;
select is(pg_temp.rounds('Ligue Gardee'), '{"firstHours": 48, "longRounds": 1, "nextHours": 24}'::jsonb,
  'it keeps the durations it was created with');
select is((select mercato_starts_at from manager_leagues where id = pg_temp.league('Ligue Gardee')),
  now() + interval '1 day', 'and takes the start');
set local role authenticated;
select set_manager_mercato(pg_temp.league('Ligue Gardee'), null, 'custom', 72, 72);
select set_manager_mercato(pg_temp.league('Ligue Gardee'), null, 'auto');
reset role;
select is(pg_temp.rounds('Ligue Gardee'), '{"firstHours": 12, "longRounds": 1, "nextHours": 6}'::jsonb,
  'back from custom rounds, it takes the general durations in force');
update manager_rules set rules = jsonb_set(rules, '{rounds}',
  '{"firstHours": 24, "longRounds": 1, "nextHours": 24}');
set local role authenticated;
select pg_temp.enter(2, 'Ligue Gardee');
select pg_temp.enter(3, 'Ligue Gardee');
select pg_temp.enter(4, 'Ligue Gardee');
select pg_temp.as_player(1);
select set_manager_mercato(pg_temp.league('Ligue Gardee'), null, 'auto');
select lives_ok($$select launch_manager_mercato(pg_temp.league('Ligue Gardee'))$$,
  'the creator launches it');
reset role;
select is((select ends_at from private.manager_open_round(pg_temp.league('Ligue Gardee'))),
  now() + interval '12 hours', 'and round 1 lasts the duration the league holds');

-- A competition of a league starts before its mercato (#2818): the creator still changes the
-- others, the started one leaves the league; the rest of the choice is checked as ever.
insert into competitions (slug, name, starts_on, ends_on)
values ('tap-early', 'Bientot commencee', current_date + 20, current_date + 20);
insert into manager_competitions (competition_id) select pg_temp.comp('tap-early');
set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Ligue Entamee', false,
  pg_temp.comp('tap-early') || pg_temp.season(3), 4);
reset role;
insert into t_leagues select id, name, invite_code from manager_leagues where name = 'Ligue Entamee';
create function pg_temp.chosen(p_name text) returns uuid[] language sql as $$
  select competition_ids from manager_leagues where id = pg_temp.league(p_name)
$$;
update competitions set starts_on = current_date - 2, ends_on = current_date + 1
where slug = 'tap-early';
select is(pg_temp.chosen('Ligue Entamee'), pg_temp.comp('tap-early') || pg_temp.season(3),
  'a competition that starts stays in the league until its creator changes them');
set local role authenticated;
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Entamee'),
      pg_temp.comp('tap-early') || pg_temp.season(2))$$,
  'FT027', null, 'the started one does not count toward the N − 1');
select throws_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Entamee'),
      pg_temp.comp('tap-over') || pg_temp.season(4))$$,
  'FT027', null, 'a started competition the league did not have is refused');
select lives_ok(
  $$select set_manager_competitions(pg_temp.league('Ligue Entamee'),
      pg_temp.comp('tap-early') || pg_temp.season(4))$$,
  'the creator adds a competition although one of theirs has started');
reset role;
select is(pg_temp.chosen('Ligue Entamee'), pg_temp.season(4), 'and the started one leaves the league');

-- A league already launched keeps its competitions, started or not.
update competitions set starts_on = current_date - 2, ends_on = current_date - 2
where slug = 'tap-season-1';
select is(cardinality(pg_temp.chosen('Ligue Lancee')), 10,
  'a launched league keeps its competitions once they start');

select ok(not has_function_privilege('anon', 'list_manager_available_competitions()', 'execute'),
  'a visitor does not list the competitions available');
select ok(not has_function_privilege('anon',
  'set_manager_competitions(uuid, uuid[], integer)', 'execute'),
  'a visitor does not set the competitions of a league');
select ok(not has_function_privilege('anon',
  'set_manager_mercato(uuid, timestamptz, text, int, int)', 'execute'),
  'a visitor does not set a mercato');

select * from finish();
rollback;
