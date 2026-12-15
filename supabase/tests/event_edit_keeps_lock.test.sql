-- pgTAP: R14, editing an event's time does not reopen its predictions (#1207). An event with a result
-- never gets a lock after now() (FT061); a locked event keeps its lock unless the admin reopens
-- it, which the admin log keeps; an open event takes the new lock. A locked event is only changed
-- with a reason (« Corriger une erreur », #1302). Rolled back at the end.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'Admin', now());
update profiles set is_admin = true where id = 'cdcdcdcd-0000-0000-0000-000000000001';

-- r: locked by its result, l: locked without a result, o: still open.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('keep-lock', 'Keep lock', current_date, current_date + 2) returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, v.slug, '100 m', 'F', now() + v.start, now() + v.lock
from c, (values ('keep-lock-r', interval '4 hours', interval '-1 hour'),
                ('keep-lock-l', interval '-1 hour', interval '-2 hours'),
                ('keep-lock-o', interval '1 day', interval '23 hours')) as v(slug, start, lock);
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, (select id from athletes order by id limit 1) a
where e.slug = 'keep-lock-r';
insert into results (event_id, athlete_id, rank)
select event_id, athlete_id, 1 from entries
where event_id = (select id from events where slug = 'keep-lock-r');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- An event with a result.
select lives_ok($$select admin_update_event('keep-lock-r', 'final', now() + interval '5 hours',
  now() + interval '5 hours', false, 'Wrong time')$$, 'the time of an event with a result can be corrected');
select is((select lock_at from events where slug = 'keep-lock-r'), now() - interval '1 hour',
  'an event with a result keeps its lock');
select throws_ok($$select admin_update_event('keep-lock-r', 'final', now() + interval '5 hours',
  now() + interval '5 hours', true, 'Reopen')$$, 'FT061', null, 'an event with a result cannot be reopened');

-- A locked event without a result.
select lives_ok($$select admin_update_event('keep-lock-l', 'final', now() + interval '3 hours',
  now() + interval '3 hours', false, 'Wrong time')$$, 'the time of a locked event can be corrected');
select is((select (starts_at, lock_at)::text from events where slug = 'keep-lock-l'),
  (now() + interval '3 hours', now() - interval '2 hours')::text,
  'a locked event keeps its lock when its time moves');
select lives_ok($$select admin_update_event('keep-lock-l', 'final', now() + interval '3 hours',
  now() + interval '2 hours', true, 'Lock set too early')$$, 'the admin reopens a locked event on purpose');
select is((select lock_at from events where slug = 'keep-lock-l'), now() + interval '2 hours',
  'the reopened event takes the new lock');
reset role;
select is((select payload ->> 'lock_at' from admin_actions
           where action = 'reopen_event'
             and event_id = (select id from events where slug = 'keep-lock-l')),
  to_jsonb(now() - interval '2 hours') #>> '{}', 'the admin log keeps the reopening and the old lock');
select is((select count(*)::int from admin_actions
           where action = 'reopen_event'
             and event_id = (select id from events where slug = 'keep-lock-r')),
  0, 'nothing is reopened when the lock stays');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cdcdcdcd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- An event still open.
select lives_ok($$select admin_update_event('keep-lock-o', 'final', now() + interval '2 days',
  now() + interval '2 days' - interval '15 minutes')$$, 'an open event is moved');
select is((select lock_at from events where slug = 'keep-lock-o'),
  now() + interval '2 days' - interval '15 minutes', 'an open event takes the new lock');

select * from finish();
rollback;
