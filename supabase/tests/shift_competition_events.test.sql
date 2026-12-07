-- pgTAP: the admin moves a competition's events with it (#1070); each keeps its Paris time and
-- its lock delay, across a change of summer time. A locked event keeps its lock, and an event
-- with a result never gets a lock in the future (#1282). Rolled back at the end.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('cfcfcfcf-0000-0000-0000-000000001070', 'admin@example.test'),
  ('cfcfcfcf-0000-0000-0000-000000001071', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cfcfcfcf-0000-0000-0000-000000001070', 'Admin', now()),
  ('cfcfcfcf-0000-0000-0000-000000001071', 'Joueur', now());
update profiles set is_admin = true where id = 'cfcfcfcf-0000-0000-0000-000000001070';

-- 18:35 in Paris on 24 Oct 2099 (summer time), locked 5 minutes before.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('shift-test', 'Shift test', '2099-10-24', '2099-10-25') returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, 'shift-test-a', '100 m', 'F', '2099-10-24 16:35:00+00', '2099-10-24 16:30:00+00' from c;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cfcfcfcf-0000-0000-0000-000000001071","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_shift_competition_events('shift-test', 7)$$, '42501', null,
  'a player cannot move the events');

select set_config('request.jwt.claims',
  '{"sub":"cfcfcfcf-0000-0000-0000-000000001070","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_shift_competition_events('no-such-competition', 7)$$, 'FT004', null,
  'an unknown competition is refused');
select is(admin_shift_competition_events('shift-test', 7), 1, 'an admin moves the events of a competition');

reset role;
select is((select to_char(starts_at at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from events where slug = 'shift-test-a'),
  '2099-10-31 18:35', 'the event keeps its Paris time a week later, in winter time');
select is((select starts_at - lock_at from events where slug = 'shift-test-a'),
  interval '5 minutes', 'the lock stays as long before the start');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cfcfcfcf-0000-0000-0000-000000001070","role":"authenticated","aal":"aal2"}', true);
select is(admin_shift_competition_events('shift-test', -7), 1, 'the events move back as well');

-- #1282: a competition under way. One event is already locked, one has a result (entered before
-- its lock, legacy data), one is still open.
reset role;
insert into athletes (id, slug, name, country_code, gender) values
  ('cfcfcfcf-0000-0000-0000-00000000a128', 'shift-athlete', 'Athlete Shift', 'FRA', 'F');
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('shift-live', 'Shift live', current_date, current_date + 2) returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, e.slug, '100 m', 'F', e.starts_at, e.lock_at from c,
  (values ('shift-live-locked', now() + interval '1 hour', now() - interval '1 hour'),
          ('shift-live-result', now() + interval '3 hours', now() + interval '2 hours'),
          ('shift-live-open', now() + interval '5 hours', now() + interval '4 hours'))
  as e(slug, starts_at, lock_at);
insert into entries (event_id, athlete_id)
select id, 'cfcfcfcf-0000-0000-0000-00000000a128' from events where slug = 'shift-live-result';
insert into results (event_id, athlete_id, rank)
select id, 'cfcfcfcf-0000-0000-0000-00000000a128', 1 from events where slug = 'shift-live-result';

create temp table shift_live_before as select slug, lock_at from events where slug like 'shift-live-%';
grant select on shift_live_before to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cfcfcfcf-0000-0000-0000-000000001070","role":"authenticated","aal":"aal2"}', true);
select is(admin_shift_competition_events('shift-live', 1), 3, 'an admin moves a competition under way');

reset role;
select is((select e.lock_at from events e where e.slug = 'shift-live-locked'),
  (select b.lock_at from shift_live_before b where b.slug = 'shift-live-locked'),
  'a locked event keeps its lock when the competition moves forward');
select ok((select lock_at <= now() from events where slug = 'shift-live-result'),
  'an event with a result never gets a lock after now');
select is((select starts_at - lock_at from events where slug = 'shift-live-open'),
  interval '1 hour', 'an open event still moves with its lock');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cfcfcfcf-0000-0000-0000-000000001070","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_shift_competition_events('shift-live', -2)$$,
  'a competition under way moves back as well');
reset role;
select ok((select lock_at <= starts_at and lock_at <= now() from events where slug = 'shift-live-locked'),
  'a locked event moved back stays locked and never locks after its start');

select * from finish();
rollback;
