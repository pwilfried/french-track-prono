-- pgTAP (#1828): my_finals, the finals the PBs are worked out from, gives the caller's own finals
-- only (general ranking points, a heat, a bonus and a draft competition left out), never to a
-- visitor, and follows a correction of the points at once. Rolled back at the end.
begin;
select plan(12);

insert into competitions (id, slug, name, city, starts_on, ends_on) values
  ('18280000-0000-0000-0000-0000000000c1', 'pb-rabat', 'Meeting PB Rabat', 'Rabat', '2026-05-31', '2026-05-31'),
  ('18280000-0000-0000-0000-0000000000c2', 'pb-lievin', 'Meeting PB Liévin', null, '2026-12-22', '2026-12-22');
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('18280000-0000-0000-0000-0000000000c3', 'pb-draft', 'Meeting PB brouillon', '2027-03-01', '2027-03-01', true);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('18280000-0000-0000-0000-0000000000e1', '18280000-0000-0000-0000-0000000000c1', 'pb-1500-f',
   '1500 m', 'F', 'final', '2026-05-31 21:00+02', '2026-05-31 20:00+02'),
  ('18280000-0000-0000-0000-0000000000e2', '18280000-0000-0000-0000-0000000000c2', 'pb-1500-m',
   '1500 m', 'M', 'final', '2026-12-22 20:00+01', '2026-12-22 19:00+01'),
  ('18280000-0000-0000-0000-0000000000e3', '18280000-0000-0000-0000-0000000000c2', 'pb-1500-heat',
   '1500 m', 'M', 'series', '2026-12-22 18:00+01', '2026-12-22 17:00+01'),
  ('18280000-0000-0000-0000-0000000000e4', '18280000-0000-0000-0000-0000000000c3', 'pb-draft-final',
   '1500 m', 'F', 'final', '2027-03-01 20:00+01', '2027-03-01 19:00+01');

insert into auth.users (id, email) values
  ('18280000-0000-0000-0000-000000000001', 'pb-one@example.test'),
  ('18280000-0000-0000-0000-000000000002', 'pb-two@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('18280000-0000-0000-0000-000000000001', 'PB Joueur Un', now()),
  ('18280000-0000-0000-0000-000000000002', 'PB Joueur Deux', now());

insert into score_events (user_id, competition_id, event_id, bonus_question_id, source, points, reason) values
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c1',
   '18280000-0000-0000-0000-0000000000e1', null, 'prediction', 8, 'prediction'),
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c2',
   '18280000-0000-0000-0000-0000000000e2', null, 'prediction', 10, 'prediction'),
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c2',
   '18280000-0000-0000-0000-0000000000e2', null, 'streak', 2, 'série'),
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c2',
   '18280000-0000-0000-0000-0000000000e3', null, 'prediction', 20, 'prediction'),
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c3',
   '18280000-0000-0000-0000-0000000000e4', null, 'prediction', 25, 'prediction'),
  ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c2',
   null, null, 'manual', 30, 'bonus'),
  ('18280000-0000-0000-0000-000000000002', '18280000-0000-0000-0000-0000000000c1',
   '18280000-0000-0000-0000-0000000000e1', null, 'prediction', 3, 'prediction');

-- A visitor cannot call it.
select ok(not has_function_privilege('anon', 'public.my_finals()', 'execute'),
  'a visitor cannot run my_finals');
set local role anon;
select throws_ok($$select my_finals()$$, '42501', null, 'a visitor is refused');
reset role;

-- Player one reads their own finals.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"18280000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(jsonb_array_length(my_finals()), 2,
  'the two finals of the player: no heat, no bonus, no draft competition');
select is((select array_agg((f ->> 'points')::int order by f ->> 'startsAt') from jsonb_array_elements(my_finals()) f),
  array[8, 12], 'the points of a final add up every line of the general ranking on it');
select is((my_finals() -> 0 ->> 'place'), 'Rabat', 'a final runs in the city of its competition');
select is((my_finals() -> 1 ->> 'place'), 'Meeting PB Liévin', 'else in the competition named');
select is((my_finals() -> 0 ->> 'family'), 'middle', 'with the family of its discipline');
select is((my_finals() -> 0 ->> 'competitionEndsOn'), '2026-05-31', 'and the last day of its competition');
select throws_ok($$insert into score_events (user_id, competition_id, event_id, source, points, reason)
  values ('18280000-0000-0000-0000-000000000001', '18280000-0000-0000-0000-0000000000c1',
          '18280000-0000-0000-0000-0000000000e1', 'manual', 50, 'triche')$$, '42501', null,
  'a player cannot write points to raise their PB');

-- Player two sees only their own final, never player one's.
select set_config('request.jwt.claims',
  '{"sub":"18280000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is(my_finals(), jsonb_build_array(jsonb_build_object(
    'eventId', '18280000-0000-0000-0000-0000000000e1', 'discipline', '1500 m', 'family', 'middle',
    'startsAt', (select to_jsonb(starts_at) from events where id = '18280000-0000-0000-0000-0000000000e1'),
    'competitionEndsOn', '2026-05-31', 'place', 'Rabat', 'points', 3)),
  'another player reads only their own final');
reset role;

-- A correction of the points shows at once.
update score_events set points = 4
where user_id = '18280000-0000-0000-0000-000000000001'
  and event_id = '18280000-0000-0000-0000-0000000000e2' and source = 'prediction';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"18280000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((my_finals() -> 1 ->> 'points')::int, 6, 'corrected points change the final at once');
reset role;

-- Without a session (a server call with no identity), nothing.
select set_config('request.jwt.claims', '', true);
set local role authenticated;
select throws_ok($$select my_finals()$$, '42501', null, 'no identity, no finals');
reset role;

select * from finish();
rollback;
