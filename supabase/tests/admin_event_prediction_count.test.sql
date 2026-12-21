-- pgTAP (#1611): only an admin (second factor) counts the predictions of an event, before the lock
-- too. Rolled back at the end.
begin;
select plan(6);

insert into auth.users (id, email) values
  ('c1611000-0000-0000-0000-000000000001', 'count-player@example.test'),
  ('c1611000-0000-0000-0000-000000000002', 'count-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c1611000-0000-0000-0000-000000000001', 'CountJoueur', now(), false),
  ('c1611000-0000-0000-0000-000000000002', 'CountAdmin', now(), true);
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c1611000-0000-0000-0000-0000000000c1', 'count-1611', 'Count 1611', current_date, current_date + 2);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c1611000-0000-0000-0000-0000000000e1', 'c1611000-0000-0000-0000-0000000000c1', 'count-1611-100',
   '100 m', 'F', now() + interval '2 days', now() + interval '1 day');
insert into athletes (id, slug, name, country_code, gender) values
  ('c1611000-0000-0000-0000-0000000000a1', 'count-a1', 'Count Un', 'FRA', 'F'),
  ('c1611000-0000-0000-0000-0000000000a2', 'count-a2', 'Count Deux', 'FRA', 'F'),
  ('c1611000-0000-0000-0000-0000000000a3', 'count-a3', 'Count Trois', 'FRA', 'F');
insert into entries (event_id, athlete_id)
select 'c1611000-0000-0000-0000-0000000000e1', id from athletes where id::text like 'c1611000-%';
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('c1611000-0000-0000-0000-000000000001', 'c1611000-0000-0000-0000-0000000000e1',
   'c1611000-0000-0000-0000-0000000000c1', 'c1611000-0000-0000-0000-0000000000a1',
   'c1611000-0000-0000-0000-0000000000a2', 'c1611000-0000-0000-0000-0000000000a3'),
  ('c1611000-0000-0000-0000-000000000002', 'c1611000-0000-0000-0000-0000000000e1',
   'c1611000-0000-0000-0000-0000000000c1', 'c1611000-0000-0000-0000-0000000000a3',
   'c1611000-0000-0000-0000-0000000000a2', 'c1611000-0000-0000-0000-0000000000a1');

select ok(not has_function_privilege('anon', 'admin_event_prediction_count(uuid)', 'execute'),
  'a visitor cannot count the predictions of an event');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1611000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_event_prediction_count('c1611000-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'a player cannot count the predictions of an event');

select set_config('request.jwt.claims',
  '{"sub":"c1611000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_event_prediction_count('c1611000-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'the admin needs their second factor to count');

select set_config('request.jwt.claims',
  '{"sub":"c1611000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(admin_event_prediction_count('c1611000-0000-0000-0000-0000000000e1'), 2,
  'the admin counts the predictions before the lock');
select is(admin_event_prediction_count(gen_random_uuid()), 0, 'an unknown event has no prediction');

reset role;
update events set lock_at = now() - interval '1 minute'
where id = 'c1611000-0000-0000-0000-0000000000e1';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1611000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(admin_event_prediction_count('c1611000-0000-0000-0000-0000000000e1'), 2,
  'the admin counts the predictions after the lock too');

select * from finish();
rollback;
