-- pgTAP: v0.64 break check (#1502). Replays, at the lowest level, the attacks on the milestone that
-- its own tests leave out: read a league mate's podium on the last final before the lock (« Il me
-- faut quoi pour gagner ? », #1839), raise one's own points on a final to forge a PB (#1828), write
-- or delete a record of a discipline sheet as a player, and have an admin save texts or records out
-- of bounds, with control characters or with HTML (#1352).
--   Players: 1 and 2 in the same league, 3 admin. Rolled back at the end.
begin;
select plan(16);

insert into auth.users (id, email)
select ('b0640000-0000-0000-0000-00000000000' || n)::uuid, 'bc064-' || n || '@example.test'
from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('b0640000-0000-0000-0000-00000000000' || n)::uuid, 'Casseur 64 ' || n, now()
from generate_series(1, 3) n;
update profiles set is_admin = true where id = 'b0640000-0000-0000-0000-000000000003';

-- The last final of the evening, still open, and player 1's podium on it.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select 'b0640000-0000-0000-0000-0000000000e1', c.id, 'bc064-100m-f', '100 m', 'F', 'final',
       now() + interval '1 day', now() + interval '1 hour'
from competitions c where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select 'b0640000-0000-0000-0000-0000000000e1', athlete_id from entries
where event_id = (select id from events where slug = 'f-100m');
insert into predictions (user_id, event_id, p1, p2, p3)
select 'b0640000-0000-0000-0000-000000000001', 'b0640000-0000-0000-0000-0000000000e1',
       a[1], a[2], a[3]
from (select array_agg(athlete_id order by athlete_id) a from entries
      where event_id = 'b0640000-0000-0000-0000-0000000000e1') x;

-- 1. #1839: the duel is computed on the server, but the mate can call the API directly.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from predictions
           where event_id = 'b0640000-0000-0000-0000-0000000000e1'), 0,
  'a league mate reads no podium on the last final before the lock');
select is((select count(*)::int from predictions
           where user_id = 'b0640000-0000-0000-0000-000000000001'), 0,
  'nor any podium of the player on an open final, whatever the filter');
reset role;

update events set lock_at = now() - interval '1 minute'
where id = 'b0640000-0000-0000-0000-0000000000e1';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from predictions
           where event_id = 'b0640000-0000-0000-0000-0000000000e1'), 1,
  'the podium shows once the final is locked, as the reveal does');
reset role;

-- 2. #1828: a PB is worked out from score_events; a player cannot raise their own line.
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select 'b0640000-0000-0000-0000-000000000002', competition_id, id, 'prediction', 3, 'prediction'
from events where id = 'b0640000-0000-0000-0000-0000000000e1';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
update score_events set points = 28 where user_id = 'b0640000-0000-0000-0000-000000000002';
select is((my_finals() -> 0 ->> 'points')::int, 3,
  'a player cannot raise the points of their own final to forge a PB');
delete from score_events where user_id = 'b0640000-0000-0000-0000-000000000002';
reset role;
select is((select count(*)::int from score_events
           where user_id = 'b0640000-0000-0000-0000-000000000002'), 1,
  'nor delete a bad final to lift their average');

-- 3. #1352: a player neither changes nor removes a record, even through the API.
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select admin_set_discipline_record('100 m', 'F', 'world', 10.49, 'Recordwoman', 1988);
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$update discipline_records set mark = 9 where discipline = '100 m'$$, '42501', null,
  'a player cannot change a record');
select throws_ok($$delete from discipline_records where discipline = '100 m'$$, '42501', null,
  'a player cannot remove a record');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'world', null, null, null)$$,
  '42501', null, 'nor remove it through the admin function');
reset role;

-- 4. #1352: even an admin saves bounded plain texts.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b0640000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_discipline_sheet('100 m', 'Une ligne droite.', repeat('a', 301))$$,
  '22023', null, 'a tip over 300 characters is refused');
select throws_ok($$select admin_set_discipline_sheet('100 m', 'Une' || chr(1) || 'ligne', null)$$,
  '23514', null, 'a control character in a text is refused');
select lives_ok($$select admin_set_discipline_sheet('100 m', '<img src=x onerror=alert(1)>', null)$$,
  'HTML is kept as plain text (React escapes it on the sheet)');
select is((select description from disciplines where name = '100 m'), '<img src=x onerror=alert(1)>',
  'stored as typed, never turned into markup by the database');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'world', -1, 'Personne', 2026)$$,
  '22023', null, 'a record mark must be above zero');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'world', 10, repeat('a', 81), 2026)$$,
  '22023', null, 'a record holder over 80 characters is refused');
select throws_ok($$select admin_set_discipline_record('100 m', 'F', 'world', 10, 'Personne', 1899)$$,
  '22023', null, 'a record year before 1900 is refused');
select throws_ok($$select admin_set_discipline_record('100 m', 'Z', 'moon', 10, 'Personne', 2026)$$,
  '22023', null, 'an unknown sex or scope is refused');
reset role;

select * from finish();
rollback;
