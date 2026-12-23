-- pgTAP (#1392): the admin settles the link to World Athletics. Only an admin (second factor)
-- links, unlinks or marks an athlete absent; a page goes to one athlete only; unlinking takes away
-- the unverified records and the gaps of the page, never a record typed by the admin; the script
-- leaves an athlete marked absent alone. Rolled back at the end.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('fcfcfcfc-0000-0000-0000-000000000001', 'player@example.test'),
  ('fcfcfcfc-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('fcfcfcfc-0000-0000-0000-000000000001', 'Joueur', now()),
  ('fcfcfcfc-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'fcfcfcfc-0000-0000-0000-000000000002';

-- Two invented athletes: Tri (to review, two candidate pages), Cua (linked to her page).
insert into athletes (id, slug, name, country_code, gender, world_athletics_id, world_athletics_status) values
  ('dede1392-0000-0000-0000-0000000000b1', 'fictwa-tri', 'Fictwa Tri', 'FRA', 'F', null, 'to_review'),
  ('dede1392-0000-0000-0000-0000000000b2', 'fictwa-cua', 'Fictwa Cua', 'ITA', 'F', '14000099', 'linked');
insert into athlete_world_athletics_candidates (athlete_id, world_athletics_id, name, country_code) values
  ('dede1392-0000-0000-0000-0000000000b1', '14000011', 'Fictwa Tri', 'FRA'),
  ('dede1392-0000-0000-0000-0000000000b1', '14000012', 'Fictwa Tri', 'BEL');

-- 1. Rights.
select ok(not has_function_privilege('anon', 'admin_link_athlete_world_athletics(uuid, text)', 'execute'),
  'a visitor cannot link an athlete to World Athletics');
select ok(not has_function_privilege('anon', 'admin_unlink_athlete_world_athletics(uuid)', 'execute'),
  'a visitor cannot unlink an athlete from World Athletics');
select ok(not has_function_privilege('anon', 'admin_mark_athlete_absent_from_world_athletics(uuid)', 'execute'),
  'a visitor cannot mark an athlete absent from World Athletics');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_link_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b1', '14000011')$$,
  '42501', null, 'a player cannot link an athlete to World Athletics');
select throws_ok($$select admin_mark_athlete_absent_from_world_athletics('dede1392-0000-0000-0000-0000000000b1')$$,
  '42501', null, 'a player cannot mark an athlete absent from World Athletics');
select throws_ok($$select admin_unlink_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b2')$$,
  '42501', null, 'a player cannot unlink an athlete from World Athletics');

-- The admin without their second factor.
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_link_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b1', '14000011')$$,
  '42501', null, 'the admin needs their second factor to link an athlete');

-- 2. The admin.
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_link_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b1', 'abc')$$,
  '22023', null, 'a World Athletics id is a number');
select throws_ok($$select admin_link_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b1', '14000099')$$,
  '23505', null, 'a page is linked to one athlete only');

select admin_link_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b1', '14000011');
select results_eq(
  $$select world_athletics_id, world_athletics_status,
           (select count(*)::int from athlete_world_athletics_candidates
            where athlete_id = 'dede1392-0000-0000-0000-0000000000b1')
    from admin_athletes where id = 'dede1392-0000-0000-0000-0000000000b1'$$,
  $$values ('14000011', 'linked', 0)$$,
  'the admin links an athlete to a candidate page, and the candidates go');
select is(
  (select count(*)::int from admin_actions
   where payload ->> 'athlete' = 'dede1392-0000-0000-0000-0000000000b1'
     and payload ->> 'world_athletics' = '14000011'),
  1, 'the link goes to the Historique');

-- Cua: a record read on her page, a record typed by the admin, and a gap on it.
reset role;
insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value, verified, source) values
  ('dede1392-0000-0000-0000-0000000000b2', '800 m', 'pr', 'outdoor', '2:00.00', 120, false, 'world_athletics'),
  ('dede1392-0000-0000-0000-0000000000b2', '1500 m', 'pr', 'outdoor', '4:00.00', 240, true, 'admin');
insert into athlete_record_gaps (athlete_id, discipline, kind, surface, source, mark, mark_value) values
  ('dede1392-0000-0000-0000-0000000000b2', '1500 m', 'pr', 'outdoor', 'world_athletics', '4:01.00', 241);
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"fcfcfcfc-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select admin_unlink_athlete_world_athletics('dede1392-0000-0000-0000-0000000000b2');
select results_eq(
  $$select world_athletics_id, world_athletics_status from admin_athletes
    where id = 'dede1392-0000-0000-0000-0000000000b2'$$,
  $$values (null::text, 'unknown')$$,
  'the admin undoes a link: the athlete is searched again');
select results_eq(
  $$select discipline, source from athlete_records
    where athlete_id = 'dede1392-0000-0000-0000-0000000000b2' order by discipline$$,
  $$values ('1500 m', 'admin')$$,
  'unlinking takes away the records of the page, never the one typed by the admin');
select is(
  (select count(*)::int from athlete_record_gaps where athlete_id = 'dede1392-0000-0000-0000-0000000000b2'),
  0, 'unlinking takes away the gaps of the page');

select admin_mark_athlete_absent_from_world_athletics('dede1392-0000-0000-0000-0000000000b2');
select is((select world_athletics_status from admin_athletes where id = 'dede1392-0000-0000-0000-0000000000b2'),
  'absent', 'the admin says an athlete has no World Athletics page');

-- 3. The script leaves an athlete marked absent alone.
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select ok(
  not admin_wa_save_candidates('dede1392-0000-0000-0000-0000000000b2',
    '[{"world_athletics_id": "14000077", "name": "Fictwa Cua", "country_code": "ITA"}]'),
  'the script proposes no page for an athlete marked absent');

select * from finish();
rollback;
