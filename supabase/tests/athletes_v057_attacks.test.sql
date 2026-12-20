-- pgTAP (#1499): break check of v0.57 (athlete data and quality). A player, or a visitor, goes
-- around the back-office and the World Athletics script: direct writes into the tables the
-- milestone added or changed (records with a surface and the world_athletics source, the link of
-- an athlete to their page, the candidate pages, the gaps, the "not a duplicate" pairs), and the
-- admin functions no other test calls as a player. Every attack is refused. Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('b5b5b5b5-0000-0000-0000-000000000001', 'break-player@example.test'),
  ('b5b5b5b5-0000-0000-0000-000000000002', 'break-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b5b5b5b5-0000-0000-0000-000000000001', 'Casseur', now()),
  ('b5b5b5b5-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'b5b5b5b5-0000-0000-0000-000000000002';

-- Two invented athletes: Uno (a manual PR, a gap read on World Athletics), Duo (not linked).
insert into athletes (id, slug, name, country_code, gender, world_athletics_id, world_athletics_status) values
  ('b5b5b5b5-aaaa-0000-0000-000000000001', 'fictbreak-uno', 'Fictbreak Uno', 'FRA', 'M', '14999001', 'linked'),
  ('b5b5b5b5-aaaa-0000-0000-000000000002', 'fictbreak-duo', 'Fictbreak Duo', 'FRA', 'M', null, 'unknown');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, verified, source) values
  ('b5b5b5b5-aaaa-0000-0000-000000000001', '100 m', 'pr', '10.20', 10.20, true, 'admin');
insert into athlete_record_gaps (athlete_id, discipline, kind, source, mark, mark_value) values
  ('b5b5b5b5-aaaa-0000-0000-000000000001', '100 m', 'pr', 'world_athletics', '10.05', 10.05);

-- 1. A visitor: no admin function of the milestone is callable.
select ok(not has_function_privilege('anon', 'admin_athlete_quality_counts()', 'execute')
          and not has_function_privilege('anon', 'admin_athletes_by_quality(text, int)', 'execute')
          and not has_function_privilege('anon', 'admin_next_athlete_duplicate()', 'execute')
          and not has_function_privilege('anon', 'admin_mark_not_duplicate(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_unmark_not_duplicate(uuid, uuid)', 'execute'),
  'a visitor cannot call the data quality functions');
select ok(not has_function_privilege('anon', 'admin_settle_record_gap(uuid, text, text, text)', 'execute')
          and not has_function_privilege('anon', 'admin_discipline_evidence(int)', 'execute')
          and not has_function_privilege('anon', 'admin_apply_deduced_disciplines(jsonb)', 'execute')
          and not has_function_privilege('anon', 'admin_undo_deduced_disciplines(uuid)', 'execute'),
  'a visitor cannot settle a gap nor deduce disciplines');

-- 2. A visitor writes a record straight into the table.
set local role anon;
select throws_ok($$insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value, source)
  values ('b5b5b5b5-aaaa-0000-0000-000000000002', '60 m', 'pr', 'indoor', '6.00', 6.00, 'world_athletics')$$,
  '42501', null, 'a visitor cannot write an indoor World Athletics record');
reset role;

-- 3. A player (second factor or not, it does not matter) goes around the back-office.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b5b5b5-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select throws_ok($$insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value, source)
  values ('b5b5b5b5-aaaa-0000-0000-000000000002', '60 m', 'pr', 'indoor', '6.00', 6.00, 'world_athletics')$$,
  '42501', null, 'a player cannot write an indoor World Athletics record');
select throws_ok($$update athlete_records set mark = '9.00', mark_value = 9.00
  where athlete_id = 'b5b5b5b5-aaaa-0000-0000-000000000001'$$,
  '42501', null, 'a player cannot lower a PB');
select throws_ok($$insert into athlete_record_gaps (athlete_id, discipline, kind, source, mark, mark_value)
  values ('b5b5b5b5-aaaa-0000-0000-000000000001', '100 m', 'sb', 'world_athletics', '9.00', 9.00)$$,
  '42501', null, 'a player cannot forge a gap');
select throws_ok($$update athlete_record_gaps set settled = 'taken'$$,
  '42501', null, 'a player cannot settle a gap in the table');
select throws_ok($$insert into athlete_world_athletics_candidates (athlete_id, world_athletics_id, name)
  values ('b5b5b5b5-aaaa-0000-0000-000000000002', '14999002', 'Fictbreak Duo')$$,
  '42501', null, 'a player cannot propose a World Athletics page');
select throws_ok($$insert into athlete_not_duplicates (athlete_a, athlete_b)
  values ('b5b5b5b5-aaaa-0000-0000-000000000001', 'b5b5b5b5-aaaa-0000-0000-000000000002')$$,
  '42501', null, 'a player cannot hide a duplicate pair');
select throws_ok($$select * from athlete_not_duplicates$$,
  '42501', null, 'a player cannot read the reviewed pairs');
select throws_ok($$insert into athletes (slug, name, country_code, gender)
  values ('fictbreak-bulk', 'Fictbreak Bulk', 'FRA', 'M')$$,
  '42501', null, 'a player cannot create an athlete');

-- The athletes table has no write policy: an update touches nothing (or is refused outright).
do $$
begin
  update athletes set world_athletics_id = '14999003', world_athletics_status = 'linked'
  where id = 'b5b5b5b5-aaaa-0000-0000-000000000002';
  update athletes set world_athletics_id = null, world_athletics_status = 'absent'
  where id = 'b5b5b5b5-aaaa-0000-0000-000000000001';
exception when insufficient_privilege then null;
end $$;

select throws_ok($$select admin_settle_record_gap('b5b5b5b5-aaaa-0000-0000-000000000001', '100 m', 'pr', 'take')$$,
  '42501', null, 'a player cannot take the value read');
select throws_ok($$select admin_unmark_not_duplicate('b5b5b5b5-aaaa-0000-0000-000000000001', 'b5b5b5b5-aaaa-0000-0000-000000000002')$$,
  '42501', null, 'a player cannot bring back a reviewed pair');
reset role;

select is((select world_athletics_status from athletes where id = 'b5b5b5b5-aaaa-0000-0000-000000000002'),
  'unknown', 'a player cannot link an athlete to a page');
select is((select world_athletics_id from athletes where id = 'b5b5b5b5-aaaa-0000-0000-000000000001'),
  '14999001', 'a player cannot unlink an athlete');
select is((select mark_value from athlete_records
  where athlete_id = 'b5b5b5b5-aaaa-0000-0000-000000000001' and discipline = '100 m' and kind = 'pr'),
  10.20, 'the manual PR is untouched');
select ok((select settled is null from athlete_record_gaps
  where athlete_id = 'b5b5b5b5-aaaa-0000-0000-000000000001'),
  'the gap is still to settle');

select * from finish();
rollback;
