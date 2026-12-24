-- pgTAP (#2461): a player excluded from the general ranking of a season (#1316) leaves, for that
-- season, every read that adds up that ranking: the big moments of the whole game (n° 1, podium of
-- the season), the rank of « Ma saison » of the others and the evening ranking. The moments already
-- published that name them hide them (as a blocked player), and come back when the exclusion is
-- undone. The cheater still reads their own points in « Ma saison ». Rolled back at the end.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('24610000-0000-0000-0000-000000000001', 'reads-cheat@example.test'),
  ('24610000-0000-0000-0000-000000000002', 'reads-fair@example.test'),
  ('24610000-0000-0000-0000-000000000003', 'reads-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('24610000-0000-0000-0000-000000000001', 'LectTricheur2461', now(), false),
  ('24610000-0000-0000-0000-000000000002', 'LectLoyal2461', now(), false),
  ('24610000-0000-0000-0000-000000000003', 'LectArbitre2461', now(), true);

create function pg_temp.as_user(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

-- A season of its own: one competition, one final; the cheater 20, the fair player 5.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2461c000-0000-0000-0000-000000000001', 'reads-2461', 'Meeting 2461', '2047-04-10', '2047-04-10');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('2461e000-0000-0000-0000-000000000001', '2461c000-0000-0000-0000-000000000001', 'reads-2461-100',
   '100 m', 'F', '2047-04-10 18:00+00', '2047-04-10 17:00+00');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select u.id::uuid, '2461c000-0000-0000-0000-000000000001', '2461e000-0000-0000-0000-000000000001',
       'prediction', u.points, 'x', '{"reasons": []}'
from (values ('24610000-0000-0000-0000-000000000001', 20),
             ('24610000-0000-0000-0000-000000000002', 5)) as u(id, points);

create temp table s (season int, line uuid);
insert into s (season) values (season_of('2047-04-10'));
grant select, update on s to authenticated;

-- Moments published before the exclusion: the cheater new n° 1 (the fair player runner-up), the
-- fair player n° 1 of an earlier evening (the cheater runner-up), the podium of the season.
insert into game_moments (key, kind, day, competition_id, user_id, other_user_id, data) values
  ('new_leader:2047-04-10', 'new_leader', '2047-04-10', '2461c000-0000-0000-0000-000000000001',
   '24610000-0000-0000-0000-000000000001', '24610000-0000-0000-0000-000000000002',
   '{"points": 20, "other_points": 5}'),
  ('new_leader:2047-04-09', 'new_leader', '2047-04-09', '2461c000-0000-0000-0000-000000000001',
   '24610000-0000-0000-0000-000000000002', '24610000-0000-0000-0000-000000000001',
   '{"points": 5, "other_points": 0}');
insert into game_moments (key, kind, day, season, data) values
  ('season_podium:' || (select season from s), 'season_podium', '2047-09-30', (select season from s),
   jsonb_build_object('podium', jsonb_build_array(
     jsonb_build_object('user_id', '24610000-0000-0000-0000-000000000001', 'points', 20, 'rank', 1),
     jsonb_build_object('user_id', '24610000-0000-0000-0000-000000000002', 'points', 5, 'rank', 2))));

-- 1. Rights of the helper -------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'private.general_exclusions(uuid[])', 'execute'),
  'a visitor cannot read the exclusions of the general ranking');
select ok(
  (select prosecdef and 'search_path=public, pg_temp' = any(proconfig) from pg_proc
   where oid = 'private.general_exclusions(uuid[])'::regprocedure),
  'the helper is security definer with a fixed search_path');

-- 2. The admin excludes the cheater from the general ranking of the season -------------------------
select pg_temp.as_user('24610000-0000-0000-0000-000000000003');
set local role authenticated;
update s set line = admin_exclude_from_ranking(array['24610000-0000-0000-0000-000000000001']::uuid[],
  null, (select season from s), 'multi_account');
select is(admin_game_season((select season from s)) -> 'podium',
  '[{"id": "24610000-0000-0000-0000-000000000002", "points": 5, "rank": 1}]'::jsonb,
  'the podium of the season leaves the excluded player out');
reset role;
select is(private.game_top(array['2461c000-0000-0000-0000-000000000001']::uuid[], 'infinity', null),
  '[{"id": "24610000-0000-0000-0000-000000000002", "points": 5, "rank": 1}]'::jsonb,
  'the n° 1 of the evening leaves the excluded player out');
select is((select count(*)::int
           from private.game_totals(array['2461c000-0000-0000-0000-000000000001']::uuid[],
                                    'infinity', null)
           where user_id = '24610000-0000-0000-0000-000000000001'), 0,
  'the totals of the whole game leave the excluded player out');

-- 3. « Ma saison » and the evening ----------------------------------------------------------------
select pg_temp.as_user('24610000-0000-0000-0000-000000000002');
set local role authenticated;
select is((select jsonb_build_object('rank', j -> 'rank', 'players', j -> 'players')
           from my_season(array['reads-2461']) j),
  '{"rank": 1, "players": 1}'::jsonb,
  'the fair player reads first of one in « Ma saison »');
select results_eq(
  $$select user_id::text, rank from evening_ranking(array['reads-2461'], '2047-04-10', false)$$,
  $$values ('24610000-0000-0000-0000-000000000002', 1)$$,
  'the evening ranking leaves the excluded player out');

-- 4. The moments already published hide the excluded player -------------------------------------
select is((select count(*)::int from game_moments(100) where key = 'new_leader:2047-04-10'), 0,
  'a moment naming the excluded player as n° 1 is no longer shown');
select results_eq(
  $$select other_pseudo, data ? 'other_points' from game_moments(100) where key = 'new_leader:2047-04-09'$$,
  $$values (null::text, false)$$,
  'the excluded runner-up is not named, nor their points');
select is((select jsonb_agg(p ->> 'pseudo')
           from game_moments(100) g, jsonb_array_elements(g.podium) p
           where g.kind = 'season_podium' and g.season = (select season from s)),
  '["LectLoyal2461"]'::jsonb,
  'the podium of the season already published leaves the excluded player out');

-- 5. The cheater still reads their own points ---------------------------------------------------
select pg_temp.as_user('24610000-0000-0000-0000-000000000001');
select is((select (j ->> 'points')::int from my_season(array['reads-2461']) j), 20,
  'the excluded player still reads their own points in « Ma saison »');
select is((select jsonb_array_length(j -> 'lines') from my_season(array['reads-2461']) j), 1,
  'the excluded player still reads their own lines');

-- 6. Undone: everything comes back -----------------------------------------------------------------
select pg_temp.as_user('24610000-0000-0000-0000-000000000003');
select lives_ok($$select admin_undo_action((select line from s))$$, 'the admin undoes the exclusion');
select pg_temp.as_user('24610000-0000-0000-0000-000000000002');
select is((select pseudo from game_moments(100) where key = 'new_leader:2047-04-10'),
  'LectTricheur2461', 'the moment of the cheater comes back once the exclusion is undone');
select is((select jsonb_build_object('rank', j -> 'rank', 'players', j -> 'players')
           from my_season(array['reads-2461']) j),
  '{"rank": 2, "players": 2}'::jsonb,
  'the fair player is second of two again');
select is((select count(*)::int from evening_ranking(array['reads-2461'], '2047-04-10', false)), 2,
  'the cheater is back in the evening ranking');
reset role;

select * from finish();
rollback;
