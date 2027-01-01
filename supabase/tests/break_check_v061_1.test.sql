-- pgTAP (#2185): the attacks of the v0.61.1 break check, limited to its fixes (#2182, #2183).
-- 1. The undo of a meeting import, replayed with athletes it created and that another meeting
--    took since through the real import (entry, PB or SB proposal, name variant): the undo is
--    refused as a whole and nothing of the other meeting goes.
-- 2. The start list paste attacked as in #2068 (volume, duplicates, long or special names, aal1,
--    refusal half-way): no athlete of a refused paste stays.
-- Everything is rolled back at the end.
begin;
select plan(35);

insert into auth.users (id, email) values
  ('b2185000-0000-0000-0000-000000000001', 'break-fix-admin@example.test'),
  ('b2185000-0000-0000-0000-000000000002', 'break-fix-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('b2185000-0000-0000-0000-000000000001', 'BreakFixAdmin', now(), true),
  ('b2185000-0000-0000-0000-000000000002', 'BreakFixJoueur', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('b2185000-0000-0000-0000-0000000000a1', 'break-fix-connue', 'Connue Corrigee', 'FRA', 'F');

-- An open event of its own for the pastes; one athlete of the seed is in its result.
create temp table fixture as
with c as (select id from competitions limit 1),
e as (
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
  select c.id, 'break-fix-start-list', '100 m', 'F', now() + interval '2 days',
         now() + interval '1 day'
  from c returning id
)
select e.id as event_id,
       (select id from athletes where slug <> 'break-fix-connue' order by id limit 1) as ranked
from e;
grant select on fixture to authenticated;
insert into entries (event_id, athlete_id) select event_id, ranked from fixture;
insert into results (event_id, athlete_id, rank) select event_id, ranked, 1 from fixture;

-- The start list lines: the athlete of the result, then the given `new` indexes.
create function paste_lines(p_new int[]) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('athlete_id', ranked, 'season_best', '11.00'))
         || coalesce((select jsonb_agg(jsonb_build_object('new', i, 'season_best', ''))
                      from unnest(p_new) i), '[]')
  from fixture
$$;
grant execute on function paste_lines(int[]) to authenticated;

-- Meeting helpers, by name.
create function meeting_of(p_name text) returns uuid language sql stable as $$
  select id from race_history_meetings where name = p_name
$$;
grant execute on function meeting_of(text) to authenticated;
create function athlete_of(p_slug text) returns uuid language sql stable as $$
  select id from athletes where slug = p_slug
$$;
grant execute on function athlete_of(text) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- ---------------------------------------------------------------------------------------------
-- 1. Undo of a meeting import (#2182)
-- ---------------------------------------------------------------------------------------------

-- Import A creates two athletes, one with her PB.
select admin_import_race_meeting(null, 'Meeting Fix A', date '2025-06-01', 'diamond_league',
  'results',
  '[{"new":0,"event":"100m Women"},{"new":1,"event":"100m Women"}]',
  '[{"new":0,"discipline":"100 m","kind":"pr","mark":"11.05"}]',
  '[{"index":0,"name":"Fixa Reprise","country":"FRA","gender":"F","slug":"fixa-reprise"},
    {"index":1,"name":"Fixa Seule","country":"FRA","gender":"F","slug":"fixa-seule"}]', '[]');
-- Import A happened an hour ago, in its own transaction (its line and its own rows share that
-- moment); the next imports are later. The log is append only: its trigger is off for this one
-- fixture update only, and the whole test is rolled back.
reset role;
alter table admin_actions disable trigger append_only;
update admin_actions set at = at - interval '1 hour'
where action = 'edit_athlete' and payload ->> 'name' = 'Meeting Fix A';
alter table admin_actions enable trigger append_only;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- Import B, through the real import, takes the first athlete: her entry and her SB.
select admin_import_race_meeting(null, 'Meeting Fix B', date '2025-06-08', 'diamond_league',
  'results',
  jsonb_build_array(jsonb_build_object('athlete', athlete_of('fixa-reprise'), 'event', '100m Women')),
  jsonb_build_array(jsonb_build_object('athlete', athlete_of('fixa-reprise'),
                                       'discipline', '100 m', 'kind', 'sb', 'mark', '11.10')),
  '[]', '[]');

select throws_ok($$select admin_undo_meeting_import(meeting_of('Meeting Fix A'))$$,
  'FT070', null, 'an import whose athlete another meeting took since is not undone');
select throws_ok($$select admin_undo_action((select id from admin_actions
    where action = 'edit_athlete' and payload ->> 'name' = 'Meeting Fix A'))$$,
  'FT070', null, 'the undo from the Historique line is refused the same way');
select is((select count(*)::int from race_history_entries where meeting_id = meeting_of('Meeting Fix B')),
  1, 'the other meeting keeps its entry');
select is((select count(*)::int from athlete_record_proposals
  where meeting_id = meeting_of('Meeting Fix B')), 1, 'the other meeting keeps its SB proposal');
select is((select count(*)::int from athletes where slug in ('fixa-reprise', 'fixa-seule')), 2,
  'a refused undo removes no athlete, not even the one nobody took');
select is((select count(*)::int from race_history_entries where meeting_id = meeting_of('Meeting Fix A')),
  2, 'a refused undo keeps the entries of the import');

-- Import B is imported again over its meeting with the PB of the athlete: the proposal of A
-- moves to B (one proposal per athlete, discipline and kind).
select admin_import_race_meeting(meeting_of('Meeting Fix B'), 'Meeting Fix B', date '2025-06-08',
  'diamond_league', 'results',
  jsonb_build_array(jsonb_build_object('athlete', 'b2185000-0000-0000-0000-0000000000a1',
                                       'event', '100m Women')),
  jsonb_build_array(jsonb_build_object('athlete', athlete_of('fixa-reprise'),
                                       'discipline', '100 m', 'kind', 'pr', 'mark', '11.01')),
  '[]', '[]');
select is((select count(*)::int from race_history_entries
  where meeting_id = meeting_of('Meeting Fix B') and athlete_id = athlete_of('fixa-reprise')), 0,
  'the meeting imported again no longer holds an entry of the athlete');
select throws_ok($$select admin_undo_meeting_import(meeting_of('Meeting Fix A'))$$,
  'FT070', null, 'a PB proposal moved to another meeting stops the undo');
select is((select meeting_id from athlete_record_proposals
  where athlete_id = athlete_of('fixa-reprise') and kind = 'pr'), meeting_of('Meeting Fix B'),
  'the PB proposal of the other meeting stays');

-- Import C, through the real import, only keeps a name variant of the athlete.
select admin_import_race_meeting(meeting_of('Meeting Fix B'), 'Meeting Fix B', date '2025-06-08',
  'diamond_league', 'results',
  jsonb_build_array(jsonb_build_object('athlete', 'b2185000-0000-0000-0000-0000000000a1',
                                       'event', '100m Women')),
  '[]', '[]', '[]');
select is((select count(*)::int from athlete_record_proposals
  where athlete_id = athlete_of('fixa-reprise') and meeting_id = meeting_of('Meeting Fix B')), 0,
  'the meeting imported again without records drops its proposal');
select admin_import_race_meeting(null, 'Meeting Fix C', date '2025-06-15', 'diamond_league',
  'results',
  jsonb_build_array(jsonb_build_object('athlete', 'b2185000-0000-0000-0000-0000000000a1',
                                       'event', '100m Women')),
  '[]', '[]',
  jsonb_build_array(jsonb_build_object('athlete', athlete_of('fixa-reprise'),
                                       'name', 'REPRISE Fixa')));
select throws_ok($$select admin_undo_meeting_import(meeting_of('Meeting Fix A'))$$,
  'FT070', null, 'a name variant kept by a later import stops the undo');
select is((select count(*)::int from athlete_name_variants
  where athlete_id = athlete_of('fixa-reprise')), 1, 'the variant kept since stays');

-- Once the other meetings hold nothing of the athlete, the undo goes through, and only the
-- athletes of A go.
reset role;
delete from athlete_name_variants where athlete_id =
  (select id from athletes where slug = 'fixa-reprise');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_undo_meeting_import(meeting_of('Meeting Fix A'))$$,
  'the import is undone once nothing of another meeting points at its athletes');
select is((select count(*)::int from athletes where slug in ('fixa-reprise', 'fixa-seule')), 0,
  'both athletes of the import are gone');
select is((select count(*)::int from race_history_entries
  where meeting_id in (meeting_of('Meeting Fix B'), meeting_of('Meeting Fix C'))), 2,
  'the other meetings keep all their entries');
select is((select count(*)::int from athletes where id = 'b2185000-0000-0000-0000-0000000000a1'), 1,
  'an athlete the imports only linked stays');

-- ---------------------------------------------------------------------------------------------
-- 2. Start list paste (#2183)
-- ---------------------------------------------------------------------------------------------

-- A visitor, a player and an admin in aal1 reach nothing.
select ok(not has_function_privilege('anon', 'admin_import_start_list(uuid, jsonb, jsonb, uuid[])',
  'execute'), 'anon cannot paste a start list');
select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_create_athletes(
    '[{"index":0,"name":"Joueur Createur","country":"FRA","gender":"F","slug":"break-fix-joueur"}]',
    'start_list')$$,
  '42501', null, 'a player cannot create athletes under the start list source');
select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0}'),
    '[{"index":0,"name":"Sans Facteur","country":"FRA","slug":"break-fix-aal1"}]')$$,
  '42501', null, 'an admin in aal1 cannot paste a start list');
select throws_ok(
  $$select admin_create_athletes(
    '[{"index":0,"name":"Sans Facteur","country":"FRA","gender":"F","slug":"break-fix-aal1"}]',
    'start_list')$$,
  '42501', null, 'an admin in aal1 cannot create athletes under the start list source');

select set_config('request.jwt.claims',
  '{"sub":"b2185000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select throws_ok(
  $$select admin_create_athletes(
    '[{"index":0,"name":"Source Inconnue","country":"FRA","gender":"F","slug":"break-fix-source"}]',
    'anything')$$,
  '22023', null, 'an unknown source of the batch is refused');

-- Volume: 101 new athletes in one paste.
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture),
    paste_lines(array(select generate_series(0, 100))),
    (select jsonb_agg(jsonb_build_object('index', i, 'name', 'Volume Colle' || i,
                                         'country', 'FRA', 'slug', 'break-fix-volume-' || i))
     from generate_series(0, 100) i))$$,
  '22023', null, '101 new athletes in one paste are refused');

-- Duplicates: the same new athlete on two lines, two athletes under one index, the same
-- athlete of the catalogue twice.
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0,0}'),
    '[{"index":0,"name":"Deux Lignes","country":"FRA","slug":"break-fix-deux-lignes"}]')$$,
  '21000', null, 'a new athlete on two lines is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0}'),
    '[{"index":0,"name":"Meme Index","country":"FRA","slug":"break-fix-index-a"},
      {"index":0,"name":"Index Partage","country":"FRA","slug":"break-fix-index-b"}]')$$,
  '22023', null, 'two new athletes under one index are refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture),
    paste_lines('{0}') || jsonb_build_array(jsonb_build_object(
      'athlete_id', 'b2185000-0000-0000-0000-0000000000a1', 'season_best', ''),
      jsonb_build_object('athlete_id', 'b2185000-0000-0000-0000-0000000000a1', 'season_best', '')),
    '[{"index":0,"name":"Avec Doublon","country":"FRA","slug":"break-fix-doublon"}]')$$,
  '21000', null, 'an athlete of the catalogue twice is refused');

-- A line pointing at an index the paste does not hold, an unknown athlete, an unknown event.
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0,7}'),
    '[{"index":0,"name":"Index Bon","country":"FRA","slug":"break-fix-index-bon"},
      {"index":1,"name":"Index Perdu","country":"FRA","slug":"break-fix-index-perdu"}]')$$,
  '22023', null, 'a line with an index the paste does not hold is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture),
    paste_lines('{0}') || jsonb_build_array(jsonb_build_object(
      'athlete_id', 'b2185000-0000-0000-0000-0000000000ff', 'season_best', '')),
    '[{"index":0,"name":"Avec Inconnue","country":"FRA","slug":"break-fix-inconnue"}]')$$,
  '23503', null, 'a line with an athlete outside the catalogue is refused');
select throws_ok(
  $$select admin_import_start_list('b2185000-0000-0000-0000-0000000000ee', '[{"new":0}]',
    '[{"index":0,"name":"Sans Epreuve","country":"FRA","slug":"break-fix-sans-epreuve"}]')$$,
  'P0002', null, 'a paste on an unknown event is refused');

-- Special names: a blank one, a control character, a name too long after a valid one.
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0}'),
    '[{"index":0,"name":"   ","country":"FRA","slug":"break-fix-blanc"}]')$$,
  '22023', null, 'a blank name is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0}'),
    '[{"index":0,"name":"Cloche\u0007Cachee","country":"FRA","slug":"break-fix-cloche"}]')$$,
  '22023', null, 'a name with a control character is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0,1}'),
    jsonb_build_array(
      jsonb_build_object('index', 0, 'name', 'Valide Avant', 'country', 'FRA',
                         'slug', 'break-fix-avant'),
      jsonb_build_object('index', 1, 'name', 'L' || repeat('o', 120), 'country', 'FRA',
                         'slug', 'break-fix-long')))$$,
  '22023', null, 'a name over 120 characters after a valid one is refused');

select is(
  (select count(*)::int from athletes where slug like 'break-fix-%' and slug <> 'break-fix-connue'),
  0, 'no athlete of a refused paste stays, not even the valid ones before the bad line');
select is(
  (select count(*)::int from entries where event_id = (select event_id from fixture)), 1,
  'a refused paste leaves the start list as it was');

-- A new athlete takes the gender of the event, whatever the paste says.
select lives_ok(
  $$select admin_import_start_list((select event_id from fixture), paste_lines('{0}'),
    '[{"index":0,"name":"Genre Force","country":"FRA","gender":"M","slug":"break-fix-genre"}]')$$,
  'a paste with a gender of its own goes through');
select is((select gender::text from athletes where slug = 'break-fix-genre'), 'F',
  'the gender of the event wins over the one of the paste');

select * from finish();
rollback;
