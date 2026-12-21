-- pgTAP (#1392): the PB and SB read on World Athletics. A surface (outdoor, indoor) in the key of
-- the records and of their gaps; the indoor disciplines; the admin_wa_save_* functions for the
-- service_role only; a manual record never replaced (a different value kept as a gap); World
-- Athletics over Wikidata, never the reverse; the lists and the Manager on outdoor records.
-- Rolled back at the end.
begin;
select plan(34);

insert into auth.users (id, email) values
  ('fdfdfdfd-0000-0000-0000-000000000001', 'player@example.test'),
  ('fdfdfdfd-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('fdfdfdfd-0000-0000-0000-000000000001', 'Joueur', now()),
  ('fdfdfdfd-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'fdfdfdfd-0000-0000-0000-000000000002';

-- Two invented athletes: Una (linked to her page and her Wikidata item), Dos (not linked).
insert into athletes (id, slug, name, country_code, gender, manager_price, wikidata_id,
                      wikidata_status, world_athletics_id, world_athletics_status) values
  ('dede1392-0000-0000-0000-0000000000a1', 'fictwa-una', 'Fictwa Una', 'FRA', 'F', 30, 'Q91392001',
   'linked', '14000001', 'linked'),
  ('dede1392-0000-0000-0000-0000000000a2', 'fictwa-dos', 'Fictwa Dos', 'BEL', 'F', 20, null,
   'unknown', null, 'unknown');
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('dede1392-0000-0000-0000-0000000000a1', '1500 m', true);
-- Una's outdoor records: a 1500 m PR typed by the admin, an 800 m PR from Wikidata, a 3000 m PR
-- from our results.
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source) values
  ('dede1392-0000-0000-0000-0000000000a1', '1500 m', 'pr', '4:00.00', 240, date '2026-06-01', true, 'admin'),
  ('dede1392-0000-0000-0000-0000000000a1', '800 m', 'pr', '2:00.00', 120, date '2025-06-01', false, 'wikidata'),
  ('dede1392-0000-0000-0000-0000000000a1', '3000 m', 'pr', '8:40.00', 520, date '2026-05-01', false, 'results');

-- 1. Schema.
select col_is_pk('athlete_records', array['athlete_id', 'discipline', 'kind', 'surface'],
  'the surface is in the key of the records');
select col_is_pk('athlete_record_gaps', array['athlete_id', 'discipline', 'kind', 'surface'],
  'the surface is in the key of the gaps');
select col_default_is('athlete_records', 'surface', 'outdoor', 'a record is outdoor by default');
select throws_ok($$insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value)
  values ('dede1392-0000-0000-0000-0000000000a1', '100 m', 'pr', 'beach', '11.00', 11)$$,
  '23514', null, 'a surface is outdoor or indoor');
select lives_ok($$insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value)
  values ('dede1392-0000-0000-0000-0000000000a2', '1500 m', 'pr', 'indoor', '4:10.00', 250),
         ('dede1392-0000-0000-0000-0000000000a2', '1500 m', 'pr', 'outdoor', '4:05.00', 245)$$,
  'an indoor PR and an outdoor PR of the same discipline live side by side');
select throws_ok($$insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value)
  values ('dede1392-0000-0000-0000-0000000000a2', '1500 m', 'pr', 'indoor', '4:09.00', 249)$$,
  '23505', null, 'one PR per discipline and surface');
select is(
  (select count(*)::int from disciplines
   where name in ('50 m', '60 m', '150 m', '300 m', '60 m haies', '1000 m', 'Mile', '2000 m',
                  '3000 m', 'Pentathlon')),
  10, 'the indoor disciplines and the missing distances exist');
select is((select count(*)::int from disciplines where name = '60m'), 0, 'no « 60m » left');

-- 2. Rights: the admin_wa_save_* functions are the script's (service_role) only.
select ok(not has_function_privilege('anon', 'admin_wa_save_record(uuid, text, text, text, text, text, numeric, date, text)', 'execute'),
  'a visitor cannot write a World Athletics record');
select ok(not has_function_privilege('authenticated', 'admin_wa_save_record(uuid, text, text, text, text, text, numeric, date, text)', 'execute'),
  'a signed-in user (admin included) cannot write a World Athletics record');
select ok(not has_function_privilege('authenticated', 'admin_wa_save_link(uuid, text)', 'execute'),
  'a signed-in user cannot write a World Athletics link');
select ok(not has_function_privilege('anon', 'admin_wa_save_candidates(uuid, jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'admin_wa_save_candidates(uuid, jsonb)', 'execute'),
  'nobody but the script sends an athlete to review');
select ok(has_function_privilege('service_role', 'admin_wa_save_record(uuid, text, text, text, text, text, numeric, date, text)', 'execute'),
  'the script writes records');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fdfdfdfd-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_wa_save_link('dede1392-0000-0000-0000-0000000000a2', '14000002')$$,
  '42501', null, 'even an admin cannot call the script''s functions from the app');
reset role;

-- 3. The script.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(not admin_wa_save_link('dede1392-0000-0000-0000-0000000000a2', '14000001'),
  'no link to a page another athlete has');
select ok(admin_wa_save_link('dede1392-0000-0000-0000-0000000000a2', '14000002'), 'a sure link is saved');
select ok(not admin_wa_save_link('dede1392-0000-0000-0000-0000000000a2', '14000003'),
  'a link, once set, changes only by the admin');
select throws_ok($$select admin_wa_save_link('dede1392-0000-0000-0000-0000000000a2', '12ab')$$,
  '22023', null, 'an id is a number');
select ok(not admin_wa_save_candidates('dede1392-0000-0000-0000-0000000000a1',
  '[{"world_athletics_id":"14000009","name":"Fictwa UNA","country_code":"FRA"}]'),
  'a linked athlete is not sent to review');
select throws_ok($$select admin_wa_save_candidates('dede1392-0000-0000-0000-0000000000a1', '[]')$$,
  '22023', null, 'a review needs one page at least');

select ok(admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', '1500 m', 'pr',
  'indoor', '3:58.00', 238, '2026-02-10', 'Meeting en salle, Hall (FRA)'),
  'an indoor PR is written next to the outdoor one');
select ok(not admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', '1500 m', 'pr',
  'outdoor', '3:59.00', 239, '2026-07-10', 'Meeting, Stade (FRA)'),
  'a PR typed by the admin is never replaced');
select results_eq(
  $$select r.mark, r.verified, r.source, g.mark, g.source, g.settled
    from athlete_records r join athlete_record_gaps g using (athlete_id, discipline, kind, surface)
    where r.athlete_id = 'dede1392-0000-0000-0000-0000000000a1' and r.discipline = '1500 m'
      and r.kind = 'pr' and r.surface = 'outdoor'$$,
  $$values ('4:00.00', true, 'admin', '3:59.00', 'world_athletics', null::text)$$,
  'the manual PR stays and the different value read is kept as an open gap');
select ok(admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', '800 m', 'pr',
  'outdoor', '2:01.00', 121, '2024-06-01', null), 'World Athletics replaces a Wikidata PR');
select ok(not admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', '3000 m', 'pr',
  'outdoor', '8:45.00', 525, '2025-06-01', null), 'a better result of ours stays');
select ok(admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', '3000 m', 'sb',
  'outdoor', '8:50.00', 530, '2026-06-01', null), 'an SB is written');
select ok(not admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000002', '400 m', 'pr',
  'outdoor', '52.00', 52, null, null), 'nothing is written on another athlete''s page');
select ok(not admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001', 'Course inventée', 'pr',
  'outdoor', '52.00', 52, null, null), 'a discipline we do not have is skipped');
select throws_ok($$select admin_wa_save_record('dede1392-0000-0000-0000-0000000000a1', '14000001',
  '400 m', 'wr', 'outdoor', '52.00', 52, null, null)$$, '22023', null, 'only a PB or an SB is read');

-- Wikidata after World Athletics.
select ok(not admin_wikidata_save_record('dede1392-0000-0000-0000-0000000000a1', 'Q91392001', '800 m',
  '1:59.00', 119, '2023-06-01', null), 'Wikidata never replaces a World Athletics PR');
select admin_wikidata_save_record('dede1392-0000-0000-0000-0000000000a1', 'Q91392001', '1500 m',
  '3:57.00', 237, '2023-06-01', null);
select results_eq(
  $$select mark, source from athlete_record_gaps
    where athlete_id = 'dede1392-0000-0000-0000-0000000000a1' and discipline = '1500 m'$$,
  $$values ('3:59.00', 'world_athletics')$$,
  'nor the gap World Athletics read on a manual PR');
reset role;

-- 4. Readers: the lists and the Manager stay on outdoor records.
set local role anon;
select results_eq(
  $$select pb from athlete_list('fictwa una', null, null, null, null, false, null, 'name', 20, 0)$$,
  $$values ('4:00.00')$$,
  'the Athletes list shows the outdoor PB, not the better indoor one');
select throws_ok($$select count(*) from athlete_world_athletics_candidates$$, '42501', null,
  'a visitor reads no candidate page');
reset role;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fdfdfdfd-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from athlete_world_athletics_candidates), 0,
  'a player reads no candidate page');
reset role;

select * from finish();
rollback;
