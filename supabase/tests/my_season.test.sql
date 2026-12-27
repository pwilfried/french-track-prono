-- pgTAP: the season of the profile in one call (#1853). A visitor cannot call it; a player reads
-- their own lines and predictions only, never another player's podium, even before the lock; a
-- blocked player stays out of the ranking as through the score lines, but sees themself (the rule
-- is a join on profiles since #1997: my_season is security definer).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('5ea50000-0000-0000-0000-000000000001', 'anna-season@example.test'),
  ('5ea50000-0000-0000-0000-000000000002', 'bob-season@example.test'),
  ('5ea50000-0000-0000-0000-000000000003', 'cleo-season@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('5ea50000-0000-0000-0000-000000000001', 'AnnaSaison', now()),
  ('5ea50000-0000-0000-0000-000000000002', 'BobSaison', now()),
  ('5ea50000-0000-0000-0000-000000000003', 'CleoSaison', now());

-- Two competitions of the season. In the first: the 100 m final (e1) and a heat (e3); in the
-- second: a final still open (e2). Every event is open to predictions: nothing is locked.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('5ea50000-0000-0000-0000-0000000000c1', 'test-season-one', 'Saison 1', current_date, current_date + 1),
  ('5ea50000-0000-0000-0000-0000000000c2', 'test-season-two', 'Saison 2', current_date, current_date + 1);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('5ea50000-0000-0000-0000-0000000000e1', '5ea50000-0000-0000-0000-0000000000c1', 'final-100', '100 m', 'F', 'final',
   now() + interval '1 day', now() + interval '1 hour'),
  ('5ea50000-0000-0000-0000-0000000000e3', '5ea50000-0000-0000-0000-0000000000c1', 'heat-100', '100 m', 'F', 'series',
   now() + interval '20 hours', now() + interval '1 hour'),
  ('5ea50000-0000-0000-0000-0000000000e2', '5ea50000-0000-0000-0000-0000000000c2', 'final-200', '200 m', 'F', 'final',
   now() + interval '2 days', now() + interval '1 hour');

-- Four athletes on every start list: a French one, the others not.
insert into athletes (id, slug, name, country_code, gender) values
  ('5ea50000-0000-0000-0000-0000000000a1', 'season-fra', 'Athlète Saison FRA', 'FRA', 'F'),
  ('5ea50000-0000-0000-0000-0000000000a2', 'season-gbr', 'Athlète Saison GBR', 'GBR', 'F'),
  ('5ea50000-0000-0000-0000-0000000000a3', 'season-usa', 'Athlète Saison USA', 'USA', 'F'),
  ('5ea50000-0000-0000-0000-0000000000a4', 'season-jam', 'Athlète Saison JAM', 'JAM', 'F');
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.competition_id in ('5ea50000-0000-0000-0000-0000000000c1', '5ea50000-0000-0000-0000-0000000000c2')
  and a.slug like 'season-%';

-- Anna picks the French athlete first on e1 and predicts e2. Bob predicts e1 and e2 with the
-- Jamaican athlete first, an athlete Anna never picks; he alone predicts the heat. The lock
-- trigger is off for this setup: the final would not open before its heat has results.
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('5ea50000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-0000000000e1', '5ea50000-0000-0000-0000-0000000000c1',
   '5ea50000-0000-0000-0000-0000000000a1', '5ea50000-0000-0000-0000-0000000000a2', '5ea50000-0000-0000-0000-0000000000a3'),
  ('5ea50000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-0000000000e2', '5ea50000-0000-0000-0000-0000000000c2',
   '5ea50000-0000-0000-0000-0000000000a2', '5ea50000-0000-0000-0000-0000000000a1', '5ea50000-0000-0000-0000-0000000000a3'),
  ('5ea50000-0000-0000-0000-000000000002', '5ea50000-0000-0000-0000-0000000000e1', '5ea50000-0000-0000-0000-0000000000c1',
   '5ea50000-0000-0000-0000-0000000000a4', '5ea50000-0000-0000-0000-0000000000a1', '5ea50000-0000-0000-0000-0000000000a2'),
  ('5ea50000-0000-0000-0000-000000000002', '5ea50000-0000-0000-0000-0000000000e2', '5ea50000-0000-0000-0000-0000000000c2',
   '5ea50000-0000-0000-0000-0000000000a4', '5ea50000-0000-0000-0000-0000000000a3', '5ea50000-0000-0000-0000-0000000000a2'),
  ('5ea50000-0000-0000-0000-000000000002', '5ea50000-0000-0000-0000-0000000000e3', '5ea50000-0000-0000-0000-0000000000c1',
   '5ea50000-0000-0000-0000-0000000000a4', '5ea50000-0000-0000-0000-0000000000a3', '5ea50000-0000-0000-0000-0000000000a2');
alter table predictions enable trigger trg_prediction_lock;

-- The points of e1: Anna found the winner (3), Bob the perfect podium (12), Cleo 20 then blocked.
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('5ea50000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-0000000000c1', '5ea50000-0000-0000-0000-0000000000e1',
   'prediction', 3, 'prediction', '{"reasons": [{"kind": "exact", "slot": 1}]}'),
  ('5ea50000-0000-0000-0000-000000000002', '5ea50000-0000-0000-0000-0000000000c1', '5ea50000-0000-0000-0000-0000000000e1',
   'prediction', 12, 'prediction', '{"reasons": [{"kind": "perfect_podium"}]}'),
  ('5ea50000-0000-0000-0000-000000000003', '5ea50000-0000-0000-0000-0000000000c1', '5ea50000-0000-0000-0000-0000000000e1',
   'prediction', 20, 'prediction', '{"reasons": []}');
update profiles set blocked_at = now() where id = '5ea50000-0000-0000-0000-000000000003';

-- The season of both competitions, read with the rights of the role in use.
create function both_seasons() returns jsonb language sql as $$
  select my_season(array['test-season-one', 'test-season-two'])
$$;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

select ok(not has_function_privilege('anon', 'public.my_season(text[])', 'execute'),
  'anon has no right on my_season');

set local role anon;
select throws_ok($$ select my_season(array['test-season-one']) $$,
  '42501', null, 'a visitor cannot read a season');

reset role;
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select throws_ok($$ select my_season(array['test-season-one']) $$,
  '42501', null, 'a caller without identity cannot read a season');

select act_as('5ea50000-0000-0000-0000-000000000001');

select is((select (both_seasons() ->> 'rank')::int), 2, 'Anna is second, behind Bob');
select is((select (both_seasons() ->> 'players')::int), 2,
  'the blocked player stays out of the ranking, as through the score lines');
select is((select (both_seasons() ->> 'points')::int), 3, 'Anna has her own points');
select is((select jsonb_array_length(both_seasons() -> 'lines')), 1, 'Anna reads her own line only');
select is((select both_seasons() -> 'lines' -> 0 ->> 'family'), 'sprint',
  'her line comes with the family of its discipline');
select is((select both_seasons() -> 'computedEvents' -> 0 ->> 'points'), '15',
  'a computed event comes with the sum of the points, never another player''s line');
select is((select both_seasons() -> 'predictedEventIds'),
  '["5ea50000-0000-0000-0000-0000000000e1", "5ea50000-0000-0000-0000-0000000000e2"]'::jsonb,
  'Anna reads her own predictions, not the heat Bob alone predicted');
select is((select both_seasons() -> 'frenchWinnerEventIds'),
  '["5ea50000-0000-0000-0000-0000000000e1"]'::jsonb, 'her winner found is French');
select is((select position('5ea50000-0000-0000-0000-0000000000a4' in both_seasons()::text)), 0,
  'nothing of Bob''s open podium comes back to Anna');
select is((select jsonb_agg(f ->> 'eventId') from jsonb_array_elements(both_seasons() -> 'finals') f),
  '["5ea50000-0000-0000-0000-0000000000e1", "5ea50000-0000-0000-0000-0000000000e2"]'::jsonb,
  'the finals of the season, heats left out');

select is((select my_season(array['test-season-two']) -> 'rank'), 'null'::jsonb,
  'a player without any line in those competitions has no rank');

-- The blocked player still counts for themself, as the row security of score_events says.
select act_as('5ea50000-0000-0000-0000-000000000003');
select is((select (both_seasons() ->> 'players')::int), 3,
  'a blocked player sees themself in their own ranking');
select is((select (both_seasons() ->> 'points')::int), 20, 'and their own points');

-- A tie on points (R9): perfect podiums, then winners found, break it; equal on all three, two
-- players share the rank (#2124: those two only break ties since then). On the second final:
-- Eve 12, Bob 9 with a perfect podium, Anna and Dan 9 with a winner found each.
reset role;
insert into auth.users (id, email) values
  ('5ea50000-0000-0000-0000-000000000004', 'dan-season@example.test'),
  ('5ea50000-0000-0000-0000-000000000005', 'eve-season@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('5ea50000-0000-0000-0000-000000000004', 'DanSaison', now()),
  ('5ea50000-0000-0000-0000-000000000005', 'EveSaison', now());
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select u::uuid, '5ea50000-0000-0000-0000-0000000000c2', '5ea50000-0000-0000-0000-0000000000e2',
       'prediction', pts, 'prediction', reasons::jsonb
from (values
  ('5ea50000-0000-0000-0000-000000000001', 9, '{"reasons": [{"kind": "exact", "slot": 1}]}'),
  ('5ea50000-0000-0000-0000-000000000002', 9, '{"reasons": [{"kind": "perfect_podium"}]}'),
  ('5ea50000-0000-0000-0000-000000000004', 9, '{"reasons": [{"kind": "exact", "slot": 1}]}'),
  ('5ea50000-0000-0000-0000-000000000005', 12, '{"reasons": []}')) v(u, pts, reasons);
set local role authenticated;

select act_as('5ea50000-0000-0000-0000-000000000002');
select is((select (my_season(array['test-season-two']) ->> 'rank')::int), 2,
  'on equal points, a perfect podium ranks Bob ahead');
select act_as('5ea50000-0000-0000-0000-000000000001');
select is((select (my_season(array['test-season-two']) ->> 'rank')::int), 3,
  'Anna comes behind the perfect podium');
select act_as('5ea50000-0000-0000-0000-000000000004');
select is((select (my_season(array['test-season-two']) ->> 'rank')::int), 3,
  'equal on points, perfect podiums and winners found, Dan shares her rank');
select is((select (my_season(array['test-season-two']) ->> 'players')::int), 4,
  'every player of the season counts, tied or not');

-- A cancelled final (#2767) can no longer be predicted: it is not asked for a full day (« Fidèle »),
-- predicted or not. Anna had predicted this one: her prediction stays hers.
reset role;
update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
where id = '5ea50000-0000-0000-0000-0000000000e2';
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000001');
select is((select jsonb_agg(f ->> 'eventId') from jsonb_array_elements(both_seasons() -> 'finals') f),
  '["5ea50000-0000-0000-0000-0000000000e1"]'::jsonb, 'a cancelled final is left out of the finals');
select is((select both_seasons() -> 'predictedEventIds'),
  '["5ea50000-0000-0000-0000-0000000000e1", "5ea50000-0000-0000-0000-0000000000e2"]'::jsonb,
  'her prediction on the cancelled final is still read');

-- A player suspended for good keeps the seasons finished before the suspension (#2380): Cleo,
-- blocked today, still counts for Anna in a season of two years ago, and only there.
reset role;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('5ea50000-0000-0000-0000-0000000000c3', 'test-season-past', 'Saison passée',
   (now() at time zone 'Europe/Paris')::date - 731, (now() at time zone 'Europe/Paris')::date - 730);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('5ea50000-0000-0000-0000-0000000000e4', '5ea50000-0000-0000-0000-0000000000c3', 'final-past',
   '100 m', 'F', 'final', now() - interval '730 days', now() - interval '731 days');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('5ea50000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-0000000000c3',
   '5ea50000-0000-0000-0000-0000000000e4', 'prediction', 3, 'prediction', '{"reasons": []}'),
  ('5ea50000-0000-0000-0000-000000000003', '5ea50000-0000-0000-0000-0000000000c3',
   '5ea50000-0000-0000-0000-0000000000e4', 'prediction', 20, 'prediction', '{"reasons": []}');
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000001');
select is((select my_season(array['test-season-past']) ->> 'rank'), '2',
  'a player suspended for good keeps their rank in a season finished before');
select is((select my_season(array['test-season-past']) ->> 'players'), '2',
  'and still counts among its players');
select is((select my_season(array['test-season-past']) -> 'computedEvents' -> 0 ->> 'points'), '23',
  'and their points stay in the sum of its events');

select * from finish();
rollback;
