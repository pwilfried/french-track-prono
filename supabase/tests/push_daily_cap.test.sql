-- pgTAP: at most 3 pushes a day per player (#1982). The 4th message is dropped and never leaves
-- later; the four guaranteed kinds always pass (and count); the count starts again at midnight,
-- Paris time; the admin alert and the admin's test push are neither limited nor counted; the
-- back-office audience does not promise a send to a player at the limit; quiet hours are gone.
-- Everything is rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('ca900000-0000-0000-0000-000000000001', 'cap-fresh@example.test'),
  ('ca900000-0000-0000-0000-000000000002', 'cap-full@example.test'),
  ('ca900000-0000-0000-0000-000000000003', 'cap-alerts@example.test'),
  ('ca900000-0000-0000-0000-000000000004', 'cap-night@example.test'),
  ('ca900000-0000-0000-0000-000000000005', 'cap-dropped@example.test'),
  ('ca900000-0000-0000-0000-000000000006', 'cap-device@example.test'),
  ('ca900000-0000-0000-0000-000000000007', 'cap-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('ca900000-0000-0000-0000-000000000001', 'CapFresh', now()),
  ('ca900000-0000-0000-0000-000000000002', 'CapFull', now()),
  ('ca900000-0000-0000-0000-000000000003', 'CapAlerts', now()),
  ('ca900000-0000-0000-0000-000000000004', 'CapNight', now()),
  ('ca900000-0000-0000-0000-000000000005', 'CapDropped', now()),
  ('ca900000-0000-0000-0000-000000000006', 'CapDevice', now()),
  ('ca900000-0000-0000-0000-000000000007', 'CapAdmin', now());
update profiles set is_admin = true where id = 'ca900000-0000-0000-0000-000000000007';

-- A message of the given kind and ref for a player, as private.push_judge() takes them.
create function pg_temp.due(p_user text, p_kind text, p_ref text) returns jsonb
language sql as $$
  select jsonb_build_object('user_id', p_user, 'kind', p_kind, 'evening', '2026-12-21',
                            'ref', p_ref, 'payload', '{}'::jsonb, 'devices', '[]'::jsonb, 'source', 0)
$$;

-- 1. Within one run. 21 Dec. 2026, 20:00 in Paris (UTC+1).
select results_eq(
  $$select ref, kept from private.push_judge(jsonb_build_array(
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'community', 'a'),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'community', 'b'),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'community', 'c'),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'community', 'd')),
    '2026-12-21 19:00+00') order by ref$$,
  $$values ('a', true), ('b', true), ('c', true), ('d', false)$$,
  'four messages due at once: the 4th is dropped');

select results_eq(
  $$select kind, kept from private.push_judge(jsonb_build_array(
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'community', 'x'),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'forgotten', ''),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'recap', ''),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'mercato_round', 'r'),
      pg_temp.due('ca900000-0000-0000-0000-000000000001', 'lineup', 'l')),
    '2026-12-21 19:00+00') order by kind$$,
  $$values ('community', false), ('forgotten', true), ('lineup', true), ('mercato_round', true),
           ('recap', true)$$,
  'the four guaranteed messages pass, count, and nothing else is added');

-- 2. A player already sent 3 pushes today.
insert into reminder_log (user_id, kind, evening, ref, sent_at) values
  ('ca900000-0000-0000-0000-000000000002', 'community', '2026-12-21', 'p1', '2026-12-21 08:00+00'),
  ('ca900000-0000-0000-0000-000000000002', 'trophy', '2026-12-21', 'p2', '2026-12-21 09:00+00'),
  ('ca900000-0000-0000-0000-000000000002', 'trash_talk', '2026-12-21', '', '2026-12-21 10:00+00');
select is(private.push_sent_on('ca900000-0000-0000-0000-000000000002', '2026-12-21 19:00+00'), 3,
  'the pushes of the day are counted');
select results_eq(
  $$select kind, kept from private.push_judge(jsonb_build_array(
      pg_temp.due('ca900000-0000-0000-0000-000000000002', 'community', 'n'),
      pg_temp.due('ca900000-0000-0000-0000-000000000002', 'admin_push', 'push:none'),
      pg_temp.due('ca900000-0000-0000-0000-000000000002', 'forgotten', ''),
      pg_temp.due('ca900000-0000-0000-0000-000000000002', 'admin_alert', 'final:x')),
    '2026-12-21 19:00+00') order by kind$$,
  $$values ('admin_alert', true), ('admin_push', false), ('community', false), ('forgotten', true)$$,
  'at the limit: a guaranteed message and the admin alert pass, the others are dropped');

-- 3. What does not count.
insert into reminder_log (user_id, kind, evening, ref, sent_at) values
  ('ca900000-0000-0000-0000-000000000003', 'admin_alert', '2026-12-21', 'a1', '2026-12-21 08:00+00'),
  ('ca900000-0000-0000-0000-000000000003', 'admin_alert', '2026-12-21', 'a2', '2026-12-21 09:00+00'),
  ('ca900000-0000-0000-0000-000000000003', 'admin_alert', '2026-12-21', 'a3', '2026-12-21 10:00+00');
select is(private.push_sent_on('ca900000-0000-0000-0000-000000000003', '2026-12-21 19:00+00'), 0,
  'the admin alerts are not counted');
insert into reminder_log (user_id, kind, evening, ref, sent_at, dropped) values
  ('ca900000-0000-0000-0000-000000000005', 'community', '2026-12-21', 'd1', '2026-12-21 08:00+00', true),
  ('ca900000-0000-0000-0000-000000000005', 'community', '2026-12-21', 'd2', '2026-12-21 09:00+00', true),
  ('ca900000-0000-0000-0000-000000000005', 'community', '2026-12-21', 'd3', '2026-12-21 10:00+00', true);
select is(private.push_sent_on('ca900000-0000-0000-0000-000000000005', '2026-12-21 19:00+00'), 0,
  'the dropped messages are not counted');

-- 4. Midnight in Paris: 3 pushes on the evening of 20 Dec. (23:30 in Paris).
insert into reminder_log (user_id, kind, evening, ref, sent_at) values
  ('ca900000-0000-0000-0000-000000000004', 'community', '2026-12-20', 'n1', '2026-12-20 22:30+00'),
  ('ca900000-0000-0000-0000-000000000004', 'community', '2026-12-20', 'n2', '2026-12-20 22:30+00'),
  ('ca900000-0000-0000-0000-000000000004', 'community', '2026-12-20', 'n3', '2026-12-20 22:30+00');
select is(
  (select kept from private.push_judge(jsonb_build_array(
     pg_temp.due('ca900000-0000-0000-0000-000000000004', 'community', 'n4')), '2026-12-20 22:50+00')),
  false, 'at 23:50 in Paris the day is full');
select is(
  (select kept from private.push_judge(jsonb_build_array(
     pg_temp.due('ca900000-0000-0000-0000-000000000004', 'community', 'n4')), '2026-12-20 23:10+00')),
  true, 'at 00:10 in Paris the count starts again');

-- 5. Through the job: four free pushes of the admin due for a player with a device.
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/cap-6', 'ca900000-0000-0000-0000-000000000006', 'k', 'a');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ca900000-0000-0000-0000-000000000007","role":"authenticated","aal":"aal2"}', true);
create temp table audience_before as select reached from admin_push_audience('all', null);
reset role;

insert into admin_pushes (created_by, title, message, link, target, send_at)
select 'ca900000-0000-0000-0000-000000000007', 'Envoi ' || i, 'Message ' || i, '/communaute', 'all',
       now() - make_interval(secs => 60 - i)
from generate_series(1, 4) i;

select is(
  (select count(*)::int from private.reminder_due()
   where user_id = 'ca900000-0000-0000-0000-000000000006' and kind = 'admin_push'), 3,
  'the job sends 3 of the 4 messages due');
select is(
  (select count(*)::int from reminder_log
   where user_id = 'ca900000-0000-0000-0000-000000000006' and dropped), 1,
  'the 4th is written as dropped');
select is(
  (select count(*)::int from private.reminder_due()
   where user_id = 'ca900000-0000-0000-0000-000000000006' and kind = 'admin_push'), 3,
  'a second call in the same run sends the same 3, nothing more is dropped');
select is(
  (select prediction_leagues from private.reminder_due()
   where user_id = 'ca900000-0000-0000-0000-000000000006' limit 1), 0,
  'each reminder says how many prediction leagues the player is in');

select private.reminder_mark_sent((
  select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
  from private.reminder_due() where user_id = 'ca900000-0000-0000-0000-000000000006'));
select is_empty(
  $$select * from private.reminder_due(now() + interval '10 minutes')
    where user_id = 'ca900000-0000-0000-0000-000000000006'$$,
  'the dropped message never leaves later');
select is((select count(*)::int from admin_pushes_history(10) where received = 0 and not test), 1,
  'the history does not count a dropped send as received');

-- The admin's test push still goes to a player at the limit.
insert into admin_pushes (created_by, title, message, link, target, test, send_at)
values ('ca900000-0000-0000-0000-000000000006', 'Test', 'Message', '/communaute', 'all', true, now());
select is(
  (select count(*)::int from private.reminder_due()
   where user_id = 'ca900000-0000-0000-0000-000000000006' and kind = 'admin_push'), 1,
  'the test push is not limited');
select private.reminder_mark_sent((
  select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
  from private.reminder_due() where user_id = 'ca900000-0000-0000-0000-000000000006'));
select is(private.push_sent_on('ca900000-0000-0000-0000-000000000006'), 3,
  'the test push is not counted');

-- A programme published for a player at the limit is dropped, for good.
insert into competitions (slug, name, starts_on, ends_on)
values ('cap-meeting', 'Meeting du Plafond', current_date + 30, current_date + 31);
insert into program_alerts (user_id, competition_id)
select 'ca900000-0000-0000-0000-000000000006', id from competitions where slug = 'cap-meeting';
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, 'cap-meeting-100m-f', '100 m', 'F', now() + interval '30 days', now() + interval '30 days'
from competitions where slug = 'cap-meeting';
select is_empty($$select * from private.program_due() where competition_slug = 'cap-meeting'$$,
  'a programme published is not sent to a player at the limit');
select is((select dropped from program_alerts a join competitions c on c.id = a.competition_id
           where c.slug = 'cap-meeting'), true, 'and it is written as dropped');

-- The back-office audience no longer counts the player.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ca900000-0000-0000-0000-000000000007","role":"authenticated","aal":"aal2"}', true);
select is((select reached from admin_push_audience('all', null)),
          (select reached - 1 from audience_before),
  'a free push does not promise a send to a player at the limit');
reset role;

-- 6. Rights unchanged: the job's functions stay out of reach of the app.
select ok(not has_function_privilege('authenticated', 'private.push_due(timestamptz)', 'execute')
          and not has_function_privilege('anon', 'private.push_due(timestamptz)', 'execute'),
  'the app cannot run the limit');
select ok(not has_function_privilege('authenticated', 'private.reminder_due(timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'private.program_due()', 'execute')
          and not has_function_privilege('authenticated', 'private.push_judge(jsonb, timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'private.push_sent_on(uuid, timestamptz)', 'execute'),
  'the app cannot read what is due');
select ok(has_function_privilege('authenticated',
            'save_reminder_settings(boolean, boolean, boolean, boolean, boolean, int, boolean)', 'execute')
          and not has_function_privilege('anon',
            'save_reminder_settings(boolean, boolean, boolean, boolean, boolean, int, boolean)', 'execute'),
  'a signed-in player saves their settings, a visitor cannot');

-- 7. Quiet hours are gone.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosrc ~ '(is_quiet|quiet_from|quiet_to)'),
  0, 'no function checks quiet hours any more');
select hasnt_column('public', 'reminder_settings', 'quiet_from', 'the settings have no quiet hours');

select * from finish();
rollback;
