-- pgTAP (#2055): the admin undoes the athletes a meeting import created. Only those athletes go,
-- only while nothing else uses them; the import and the undo are lines of the Historique.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('d2055000-0000-0000-0000-000000000001', 'admin-undo-imp@example.test'),
  ('d2055000-0000-0000-0000-000000000002', 'player-undo-imp@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d2055000-0000-0000-0000-000000000001', 'AdminImp', now(), true),
  ('d2055000-0000-0000-0000-000000000002', 'JoueuseImp', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('d2055000-0000-0000-0000-0000000000a1', 'undo-connue', 'Connue Annule', 'FRA', 'F');

select ok(not has_function_privilege('anon', 'admin_undo_meeting_import(uuid)', 'execute'),
  'anon cannot undo an import');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select admin_import_race_meeting(null, 'Meeting Annule', date '2025-06-01', 'diamond_league',
  'results',
  '[{"new":0,"event":"100m Women"},
    {"athlete":"d2055000-0000-0000-0000-0000000000a1","event":"100m Women"}]', '[]',
  '[{"index":0,"name":"Fict Annulee","country":"FRA","gender":"F","slug":"fict-annulee"}]', '[]');
select admin_import_race_meeting(null, 'Meeting Garde', date '2025-06-02', 'diamond_league',
  'results',
  '[{"new":0,"event":"100m Women"},
    {"athlete":"d2055000-0000-0000-0000-0000000000a1","event":"100m Women"}]', '[]',
  '[{"index":0,"name":"Fict Gardee","country":"FRA","gender":"F","slug":"fict-gardee"}]', '[]');

select is((select count(*)::int from admin_actions where action = 'edit_athlete'
  and reversible and payload ->> 'action' = 'import_meeting'), 2,
  'each import that created athletes is a reversible line');

-- A player cannot undo.
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting Annule'))$$,
  '42501', null, 'a player cannot undo an import');

select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_meeting_import('d2055000-0000-0000-0000-0000000000ff')$$,
  'P0002', null, 'an unknown meeting has nothing to undo');

select lives_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting Annule'))$$,
  'the admin undoes the import');
select is((select count(*)::int from athletes where slug = 'fict-annulee'), 0,
  'the athlete it created is gone');
select is((select count(*)::int from athletes where id = 'd2055000-0000-0000-0000-0000000000a1'), 1,
  'an athlete it only linked stays');
select is((select count(*)::int from athletes where slug = 'fict-gardee'), 1,
  'the athlete of another import stays');
select is((select count(*)::int from admin_actions where action = 'edit_athlete'
  and payload ->> 'action' = 'undo_import_meeting'), 1, 'the undo is a line of the Historique');
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting Annule'))$$,
  'P0002', null, 'an import is undone once');

-- An athlete used elsewhere since (here a price in a competition would do; a record of the
-- athlete is enough to stop the undo) keeps the import.
reset role;
insert into athlete_disciplines (athlete_id, discipline)
select id, '100 m' from athletes where slug = 'fict-gardee';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting Garde'))$$,
  'FT070', null, 'an athlete used since is not removed');
select is((select count(*)::int from athletes where slug = 'fict-gardee'), 1,
  'the athlete used since stays');

select * from finish();
rollback;
