-- pgTAP (#2068): the attacks of the v0.61 break check that the database repels. An admin without
-- the second factor (session aal1) and a visitor reach none of the new admin functions; a batch of
-- athletes over the bounds, with a duplicate inside or a name too long leaves nothing behind; a
-- second device or a device added again does not give a player more than 3 pushes a day.
-- Everything is rolled back at the end.
begin;
select plan(23);

insert into auth.users (id, email) values
  ('b2068000-0000-0000-0000-000000000001', 'break-admin@example.test'),
  ('b2068000-0000-0000-0000-000000000002', 'break-two-devices@example.test'),
  ('b2068000-0000-0000-0000-000000000003', 'break-full@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('b2068000-0000-0000-0000-000000000001', 'BreakAdmin', now(), true),
  ('b2068000-0000-0000-0000-000000000002', 'BreakDeux', now(), false),
  ('b2068000-0000-0000-0000-000000000003', 'BreakPlein', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('b2068000-0000-0000-0000-0000000000a1', 'break-connue', 'Connue Cassee', 'FRA', 'F');
insert into clubs (id, name, city, department, source, validated) values
  ('b2068000-1111-0000-0000-000000000001', 'Break Club', 'Cassis', '13', 'player', false);

-- 1. A visitor calls nothing.
select ok(not has_function_privilege('anon', 'admin_create_athletes(jsonb, text)', 'execute'),
  'anon cannot create athletes');
select ok(not has_function_privilege('anon',
  'admin_import_race_meeting(uuid, text, date, text, text, jsonb, jsonb, jsonb, jsonb)', 'execute'),
  'anon cannot import a meeting');
select ok(not has_function_privilege('anon', 'admin_undo_club_change(uuid)', 'execute'),
  'anon cannot undo a club change');
select ok(not has_function_privilege('anon', 'admin_club_merges(uuid)', 'execute'),
  'anon cannot list the merges of a club');
select ok(not has_function_privilege('anon', 'create_athlete(text, text, text, text)', 'execute'),
  'anon cannot create an athlete one by one');
select ok(not has_table_privilege('anon', 'admin_athletes', 'select'),
  'anon cannot read the admin view of the athletes');

-- 2. An admin who did not pass the second factor (aal1) is a player for the database.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b2068000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Sans Facteur","country":"FRA","gender":"F","slug":"sans-facteur"}]')$$,
  '42501', null, 'an admin in aal1 cannot create athletes');
select throws_ok(
  $$select create_athlete('Sans Facteur', 'FRA', 'F', 'sans-facteur')$$,
  '42501', null, 'an admin in aal1 cannot create an athlete one by one');
select throws_ok(
  $$select admin_import_race_meeting(null, 'Meeting Sans Facteur', date '2025-06-01',
    'diamond_league', 'results', '[{"athlete":"b2068000-0000-0000-0000-0000000000a1","event":"100m Women"}]',
    '[]', '[]', '[]')$$,
  '42501', null, 'an admin in aal1 cannot import a meeting');
select throws_ok($$select admin_undo_meeting_import('b2068000-0000-0000-0000-0000000000ff')$$,
  '42501', null, 'an admin in aal1 cannot undo an import');
select throws_ok($$select admin_merge_club('b2068000-1111-0000-0000-000000000001',
    'b2068000-1111-0000-0000-000000000001')$$,
  '42501', null, 'an admin in aal1 cannot merge a club');
select throws_ok($$select admin_undo_club_change('b2068000-1111-0000-0000-000000000001')$$,
  '42501', null, 'an admin in aal1 cannot undo a club change');
select throws_ok($$select * from admin_club_merges('b2068000-1111-0000-0000-000000000001')$$,
  '42501', null, 'an admin in aal1 cannot list the merges of a club');
select is((select count(*)::int from admin_athletes), 0,
  'an admin in aal1 reads nothing in the admin view of the athletes');
select throws_ok($$select * from athlete_race_counts('b2068000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'an admin in aal1 cannot read the race counts');

-- 3. Athletes in bulk through the meeting import: nothing is left by a refused batch.
select set_config('request.jwt.claims',
  '{"sub":"b2068000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_import_race_meeting(null, 'Meeting Volume', date '2025-06-01', 'diamond_league',
    'results',
    (select jsonb_agg(jsonb_build_object('new', i, 'event', '100m Women')) from generate_series(0, 100) i),
    '[]',
    (select jsonb_agg(jsonb_build_object('index', i, 'name', 'Volume Numero' || i, 'country', 'FRA',
                                         'gender', 'F', 'slug', 'break-volume-' || i))
     from generate_series(0, 100) i),
    '[]')$$,
  '22023', null, '101 athletes in one import are refused');
select throws_ok(
  $$select admin_import_race_meeting(null, 'Meeting Doublon Interne', date '2025-06-01',
    'diamond_league', 'results', '[{"new":0,"event":"100m Women"},{"new":1,"event":"100m Women"}]',
    '[]',
    '[{"index":0,"name":"Double Cassee","country":"FRA","gender":"F","slug":"break-double"},
      {"index":1,"name":"DOUBLE  cassée","country":"FRA","gender":"F","slug":"break-double"}]',
    '[]')$$,
  '23505', null, 'the same new athlete twice in one import is refused');
select throws_ok(
  $$select admin_import_race_meeting(null, 'Meeting Nom Long', date '2025-06-01', 'diamond_league',
    'results', '[{"new":0,"event":"100m Women"},{"new":1,"event":"100m Women"}]', '[]',
    jsonb_build_array(
      jsonb_build_object('index', 0, 'name', 'Correcte Avant', 'country', 'FRA', 'gender', 'F',
                         'slug', 'break-avant'),
      jsonb_build_object('index', 1, 'name', 'N' || repeat('a', 120), 'country', 'FRA',
                         'gender', 'F', 'slug', 'break-long')),
    '[]')$$,
  '22023', null, 'a name over 120 characters is refused');
select is(
  (select count(*)::int from athletes where slug like 'break-volume-%' or slug like 'break-double%'
     or slug in ('break-avant', 'break-long')),
  0, 'no athlete of a refused import stays, not even the valid ones before the bad line');
select is(
  (select count(*)::int from race_history_meetings
   where name in ('Meeting Volume', 'Meeting Doublon Interne', 'Meeting Nom Long')),
  0, 'no meeting of a refused import stays');
reset role;

-- 4. Pushes: the limit is per player, not per device. Two devices get one message, counted once.
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/break-2a', 'b2068000-0000-0000-0000-000000000002', 'k', 'a'),
  ('https://push.example.test/break-2b', 'b2068000-0000-0000-0000-000000000002', 'k', 'a'),
  ('https://push.example.test/break-3a', 'b2068000-0000-0000-0000-000000000003', 'k', 'a');
-- The player at the limit already had 3 pushes today.
insert into reminder_log (user_id, kind, evening, ref, sent_at)
select 'b2068000-0000-0000-0000-000000000003', 'community', (now() at time zone 'Europe/Paris')::date,
       'break-' || i, now()
from generate_series(1, 3) i;
-- Reopening the app on a new phone: a device added, the old one gone.
delete from push_subscriptions where endpoint = 'https://push.example.test/break-3a';
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/break-3b', 'b2068000-0000-0000-0000-000000000003', 'k', 'a');

insert into admin_pushes (created_by, title, message, link, target, send_at)
values ('b2068000-0000-0000-0000-000000000001', 'Envoi cassé', 'Message', '/communaute', 'all',
        now() - interval '30 seconds');

select is(
  (select jsonb_array_length(devices) from private.reminder_due()
   where user_id = 'b2068000-0000-0000-0000-000000000002' and kind = 'admin_push'),
  2, 'a player with two devices gets one message, for both');
select is_empty(
  $$select * from private.reminder_due()
    where user_id = 'b2068000-0000-0000-0000-000000000003' and kind = 'admin_push'$$,
  'a new device does not give a player at the limit a 4th push');
select private.reminder_mark_sent((
  select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
  from private.reminder_due()
  where user_id = 'b2068000-0000-0000-0000-000000000002' and kind = 'admin_push'));
select is(private.push_sent_on('b2068000-0000-0000-0000-000000000002'), 1,
  'the message sent to two devices counts once');

select * from finish();
rollback;
