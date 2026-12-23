-- pgTAP (#2055): the admin undoes the athletes a meeting import created. Only those athletes go,
-- only while nothing else uses them; the import and the undo are lines of the Historique.
begin;
select plan(20);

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

-- #2182: rows another meeting wrote for an athlete the import created stop the undo, else the
-- cascade would remove them with her. Import A creates her, import B links her.
select admin_import_race_meeting(null, 'Meeting A', date '2025-06-01', 'diamond_league', 'results',
  '[{"new":0,"event":"100m Women"}]', '[]',
  '[{"index":0,"name":"Fict Nouvelle","country":"FRA","gender":"F","slug":"fict-nouvelle"}]', '[]');
select admin_import_race_meeting(null, 'Meeting B', date '2025-06-08', 'diamond_league', 'results',
  jsonb_build_array(jsonb_build_object('athlete', (select id from athletes where slug = 'fict-nouvelle'),
                                       'event', '100m Women')), '[]', '[]', '[]');
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting A'))$$,
  'FT070', null, 'an athlete with an entry of another meeting is not removed');
select is((select count(*)::int from race_history_entries e
  join race_history_meetings m on m.id = e.meeting_id where m.name = 'Meeting B'), 1,
  'the other meeting keeps its entry');

-- A PB or SB proposed by another meeting stops the undo too.
reset role;
delete from race_history_entries where meeting_id =
  (select id from race_history_meetings where name = 'Meeting B');
insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
select a.id, '100 m', 'sb', '11.20', m.id from athletes a, race_history_meetings m
where a.slug = 'fict-nouvelle' and m.name = 'Meeting B';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting A'))$$,
  'FT070', null, 'an athlete with a record proposal of another meeting is not removed');
select is((select count(*)::int from athlete_record_proposals p
  join athletes a on a.id = p.athlete_id where a.slug = 'fict-nouvelle'), 1,
  'the proposal of the other meeting stays');

-- A name variant kept after the import stops the undo too.
reset role;
delete from athlete_record_proposals where athlete_id =
  (select id from athletes where slug = 'fict-nouvelle');
insert into athlete_name_variants (athlete_id, name, created_at)
select id, 'NOUVELLE Fict', now() + interval '1 minute' from athletes where slug = 'fict-nouvelle';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting A'))$$,
  'FT070', null, 'an athlete with a name variant kept since is not removed');
select is((select count(*)::int from athlete_name_variants v
  join athletes a on a.id = v.athlete_id where a.slug = 'fict-nouvelle'), 1,
  'the variant kept since stays');

-- Only the import's own rows left: the undo removes the athlete with them.
reset role;
delete from athlete_name_variants where athlete_id =
  (select id from athletes where slug = 'fict-nouvelle');
insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
select a.id, '100 m', 'pr', '11.10', m.id from athletes a, race_history_meetings m
where a.slug = 'fict-nouvelle' and m.name = 'Meeting A';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2055000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting A'))$$,
  'the import whose rows are all its own is undone');
select is((select count(*)::int from athletes where slug = 'fict-nouvelle'), 0,
  'its athlete goes with its own entry and proposal');

select * from finish();
rollback;
