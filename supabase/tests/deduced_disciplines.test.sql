-- pgTAP: "Prendre les n disciplines déduites" (#1318): rights, exact matching, bounded batch,
-- double send, undo.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('d1d1d1d1-0000-0000-0000-000000000001', 'deduced-admin@example.test'),
  ('d1d1d1d1-0000-0000-0000-000000000002', 'deduced-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d1d1d1d1-0000-0000-0000-000000000001', 'Admin Déduit', now(), true),
  ('d1d1d1d1-0000-0000-0000-000000000002', 'Joueur Déduit', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('d1d1d1d1-aaaa-0000-0000-000000000001', 'deduced-exact-pgtap', 'Exacte Déduite', 'FRA', 'F'),
  ('d1d1d1d1-aaaa-0000-0000-000000000002', 'deduced-near-pgtap', 'Proche Déduite', 'FRA', 'F');
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('d1d1d1d1-bbbb-0000-0000-000000000001', 'Meeting Déduit Test', date '2026-06-01', 'other', 'results');
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('d1d1d1d1-bbbb-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-000000000001', '100 M'),
  ('d1d1d1d1-bbbb-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-000000000002', '100m');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_discipline_evidence(10)$$, '42501', null, 'a player cannot read the evidence');
select throws_ok($$select * from admin_apply_deduced_disciplines('[]'::jsonb)$$, '42501', null, 'a player cannot apply');
select throws_ok($$select admin_undo_deduced_disciplines(gen_random_uuid())$$, '42501', null, 'a player cannot undo');

-- An admin who has not passed the second factor is refused too.
select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select * from admin_apply_deduced_disciplines('[]'::jsonb)$$, '42501', null, 'an admin without the second factor cannot apply');

select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from admin_discipline_evidence(200)
  where athlete_id = 'd1d1d1d1-aaaa-0000-0000-000000000001'), 1, 'the exact event is evidence');
select is((select count(*)::int from admin_discipline_evidence(200)
  where athlete_id = 'd1d1d1d1-aaaa-0000-0000-000000000002'), 0, 'a near event is not');

select throws_ok(
  $$select * from admin_apply_deduced_disciplines((
    select jsonb_agg(jsonb_build_object('athlete_id', gen_random_uuid(), 'discipline', '100 m', 'is_primary', true))
    from generate_series(1, 201)))$$,
  '54000', null, 'an oversized batch is refused');

-- Forged items: a near event, and an event that is not the discipline asked.
select is((select applied from admin_apply_deduced_disciplines(jsonb_build_array(
  jsonb_build_object('athlete_id', 'd1d1d1d1-aaaa-0000-0000-000000000002', 'discipline', '100 m', 'is_primary', true),
  jsonb_build_object('athlete_id', 'd1d1d1d1-aaaa-0000-0000-000000000001', 'discipline', '200 m', 'is_primary', true)))),
  0, 'a discipline the history does not show by its exact name is not written');

create temp table lot as
  select * from admin_apply_deduced_disciplines(jsonb_build_array(
    jsonb_build_object('athlete_id', 'd1d1d1d1-aaaa-0000-0000-000000000001', 'discipline', '100 m', 'is_primary', true)));
grant select on lot to authenticated;
select is((select applied from lot), 1, 'the exact match is written');
select is((select discipline from athlete_disciplines where athlete_id = 'd1d1d1d1-aaaa-0000-0000-000000000001'),
  '100 m', 'with the discipline name as spelled in the table');
select is((select applied from admin_apply_deduced_disciplines(jsonb_build_array(
  jsonb_build_object('athlete_id', 'd1d1d1d1-aaaa-0000-0000-000000000001', 'discipline', '100 m', 'is_primary', true)))),
  0, 'a double send touches nobody');
select is(admin_undo_deduced_disciplines((select batch from lot)), 1, 'Annuler removes the batch');
select is(admin_undo_deduced_disciplines((select batch from lot)), 0, 'and only once');

select * from finish();
rollback;
