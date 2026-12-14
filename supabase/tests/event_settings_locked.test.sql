-- pgTAP: R16, after its lock, an event's time, round and lock change only with « Corriger une erreur »
-- and a reason (#1302). Without one the database refuses (FT074), even through a direct API call;
-- the reason goes to the admin log. An event still open changes without a reason. Rolled back.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('cececece-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cececece-0000-0000-0000-000000000001', 'Admin', now());
update profiles set is_admin = true where id = 'cececece-0000-0000-0000-000000000001';

-- l: locked an hour ago, o: still open.
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('settings-lock', 'Settings lock', current_date, current_date + 2) returning id
)
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, v.slug, '100 m', 'F', 'final', now() + v.start, now() + v.lock
from c, (values ('settings-lock-l', interval '-30 minutes', interval '-1 hour'),
                ('settings-lock-o', interval '1 day', interval '23 hours')) as v(slug, start, lock);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cececece-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- A locked event, without a reason.
select throws_ok($$select admin_update_event('settings-lock-l', 'final', now() + interval '2 hours',
  now() - interval '1 hour')$$, 'FT074', null, 'the time of a locked event needs a reason');
select throws_ok($$select admin_update_event('settings-lock-l', 'semi', now() - interval '30 minutes',
  now() - interval '1 hour')$$, 'FT074', null, 'the round of a locked event needs a reason');
select throws_ok($$select admin_update_event('settings-lock-l', 'final', now() - interval '30 minutes',
  now() + interval '1 hour', true)$$, 'FT074', null, 'reopening a locked event needs a reason');
select throws_ok($$select admin_update_event('settings-lock-l', 'final', now() + interval '2 hours',
  now() - interval '1 hour', false, '   ')$$, 'FT074', null, 'a blank reason is no reason');
select throws_ok($$select admin_update_event('settings-lock-l', 'final', now() + interval '2 hours',
  now() - interval '1 hour', false, repeat('x', 201))$$, 'FT074', null,
  'a reason longer than 200 characters is refused');
select is((select (round, starts_at)::text from events where slug = 'settings-lock-l'),
  ('final', now() - interval '30 minutes')::text, 'the refused changes left the event as it was');
select lives_ok($$select admin_update_event('settings-lock-l', 'final', now() - interval '30 minutes',
  now() - interval '1 hour')$$, 'saving a locked event unchanged needs no reason');

-- A locked event, with a reason.
select lives_ok($$select admin_update_event('settings-lock-l', 'final', now() + interval '2 hours',
  now() - interval '1 hour', false, '  Wrong time on the schedule ')$$,
  'the admin corrects a locked event with a reason');
select is((select starts_at from events where slug = 'settings-lock-l'), now() + interval '2 hours',
  'the corrected time is saved');
reset role;
select is((select payload ->> 'reason' from admin_actions
           where action = 'edit_competition'
             and event_id = (select id from events where slug = 'settings-lock-l')
             and payload ? 'reason'),
  'Wrong time on the schedule', 'the admin log keeps the reason, trimmed');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cececece-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- An open event.
select lives_ok($$select admin_update_event('settings-lock-o', 'semi', now() + interval '2 days',
  now() + interval '2 days' - interval '5 minutes')$$, 'an open event changes without a reason');

-- Rights.
select ok(not has_function_privilege('anon',
  'admin_update_event(text, text, timestamptz, timestamptz, boolean, text)', 'execute'),
  'a visitor cannot call admin_update_event');

select * from finish();
rollback;
