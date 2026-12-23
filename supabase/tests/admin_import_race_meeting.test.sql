-- pgTAP (#2075): a meeting import is all or nothing. admin_import_race_meeting creates the
-- athletes, keeps the variants and saves the meeting in one transaction; a refused step leaves no
-- athlete, no variant and no meeting. Admin only. Rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('d2075000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('d2075000-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2075000-0000-0000-0000-000000000001', 'Admin', now()),
  ('d2075000-0000-0000-0000-000000000002', 'Joueuse', now());
update profiles set is_admin = true where id = 'd2075000-0000-0000-0000-000000000001';
insert into athletes (id, slug, name, country_code, gender) values
  ('d2075000-0000-0000-0000-0000000000a1', 'import-connue', 'Connue Fictive', 'FRA', 'F'),
  ('d2075000-0000-0000-0000-0000000000a2', 'import-proche', 'Proche Fictive', 'FRA', 'F');
-- A meeting with results: a start list of the same meeting cannot replace them.
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('d2075000-0000-0000-0000-0000000000e1', 'Meeting Gardé', '2025-07-01', 'diamond_league',
   'results');

select ok(not has_function_privilege('anon',
  'admin_import_race_meeting(uuid, text, date, text, text, jsonb, jsonb, jsonb, jsonb)', 'execute'),
  'anon cannot import a meeting');

set local role authenticated;
-- A player.
select set_config('request.jwt.claims',
  '{"sub":"d2075000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_import_race_meeting(null, 'Meeting Joueuse', date '2025-06-01',
    'diamond_league', 'results', '[{"new":0,"event":"100m Women"}]', '[]',
    '[{"index":0,"name":"Fict Joueuse","country":"FRA","gender":"F","slug":"fict-joueuse"}]', '[]')$$,
  '42501', null, 'a player cannot import a meeting');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"d2075000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from athletes where slug = 'fict-joueuse'), 0,
  'the refused player created no athlete');

-- A start list over results: refused after the athlete and the variant were written.
select throws_ok($$select admin_import_race_meeting(null, 'meeting gardé', date '2025-07-01',
    'diamond_league', 'start_list', '[{"new":0,"event":"100m Women"}]', '[]',
    '[{"index":0,"name":"Fict Liste","country":"FRA","gender":"F","slug":"fict-liste"}]',
    '[{"athlete":"d2075000-0000-0000-0000-0000000000a2","name":"Proche Fictiv"}]')$$,
  'FT077', null, 'a start list does not replace results');
select is((select count(*)::int from athletes where slug like 'fict-liste%'), 0,
  'a start list refused leaves no athlete');
select is((select count(*)::int from athlete_name_variants
           where athlete_id = 'd2075000-0000-0000-0000-0000000000a2'), 0,
  'a start list refused leaves no variant');

-- An unknown meeting reopened.
select throws_ok($$select admin_import_race_meeting('d2075000-0000-0000-0000-0000000000ff',
    'Meeting Inconnu', date '2025-06-01', 'diamond_league', 'results',
    '[{"new":0,"event":"100m Women"}]', '[]',
    '[{"index":0,"name":"Fict Inconnue","country":"FRA","gender":"F","slug":"fict-inconnue"}]',
    '[{"athlete":"d2075000-0000-0000-0000-0000000000a2","name":"Proche Fictiv"}]')$$,
  'P0002', null, 'an unknown meeting is refused');
select is((select count(*)::int from athletes where slug like 'fict-inconnue%'), 0,
  'an unknown meeting leaves no athlete');
select is((select count(*)::int from athlete_name_variants
           where athlete_id = 'd2075000-0000-0000-0000-0000000000a2'), 0,
  'an unknown meeting leaves no variant');

-- An athlete already in the catalogue: neither the variant nor the meeting is kept.
select throws_ok($$select admin_import_race_meeting(null, 'Meeting Doublon', date '2025-06-01',
    'diamond_league', 'results',
    '[{"athlete":"d2075000-0000-0000-0000-0000000000a1","event":"100m Women"}]', '[]',
    '[{"index":0,"name":"Connue Fictive","country":"FRA","gender":"F","slug":"connue-fictive"}]',
    '[{"athlete":"d2075000-0000-0000-0000-0000000000a2","name":"Proche Fictiv"}]')$$,
  '23505', null, 'an athlete already in the catalogue is refused');
select is((select count(*)::int from race_history_meetings where name = 'Meeting Doublon'), 0,
  'a duplicate athlete leaves no meeting');
select is((select count(*)::int from athlete_name_variants
           where athlete_id = 'd2075000-0000-0000-0000-0000000000a2'), 0,
  'a duplicate athlete leaves no variant');

-- A meeting with nothing to save (no entry): the athlete is not kept.
select throws_ok($$select admin_import_race_meeting(null, 'Meeting Vide', date '2025-06-01',
    'diamond_league', 'results', '[]', '[]',
    '[{"index":0,"name":"Fict Vide","country":"FRA","gender":"F","slug":"fict-vide"}]', '[]')$$,
  '22023', null, 'a meeting without entries is refused');
select is((select count(*)::int from athletes where slug like 'fict-vide%'), 0,
  'a meeting refused as invalid leaves no athlete');

-- All good: the athlete created, the variant kept, the meeting saved with both.
select lives_ok($$select admin_import_race_meeting(null, 'Meeting Complet', date '2025-06-01',
    'diamond_league', 'results',
    '[{"new":3,"event":"100m Women"},
      {"athlete":"d2075000-0000-0000-0000-0000000000a2","event":"100m Women"},
      {"athlete":"d2075000-0000-0000-0000-0000000000a1","event":"200m Women"}]',
    '[{"new":3,"discipline":"100 m","kind":"pr","mark":"11.20"}]',
    '[{"index":3,"name":"Fict Nouvelle","country":"FRA","gender":"F","slug":"fict-nouvelle"}]',
    '[{"athlete":"d2075000-0000-0000-0000-0000000000a2","name":"Proche Fictiv"}]')$$,
  'the admin imports a meeting with a new athlete and a variant');
select is((select count(*)::int from athletes where slug = 'fict-nouvelle'), 1,
  'the new athlete is in the catalogue');
select is((select count(*)::int from athlete_name_variants
           where athlete_id = 'd2075000-0000-0000-0000-0000000000a2' and name = 'Proche Fictiv'), 1,
  'the variant is kept');
select is((select count(*)::int from race_history_entries e
           join race_history_meetings m on m.id = e.meeting_id
           where m.name = 'Meeting Complet'), 3,
  'the meeting lists the new athlete with the others');
select is((select p.mark from athlete_record_proposals p
           join athletes a on a.id = p.athlete_id
           where a.slug = 'fict-nouvelle' and p.kind = 'pr'),
  '11.20', 'the PB of the new athlete is proposed');

select * from finish();
rollback;
