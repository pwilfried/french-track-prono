-- pgTAP: "Appliquer les n prix proposés" (#2010): rights, no overwrite, bounded batch, bad
-- values, double send, undo.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('d2d2d2d2-0000-0000-0000-000000000001', 'priced-admin@example.test'),
  ('d2d2d2d2-0000-0000-0000-000000000002', 'priced-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d2d2d2d2-0000-0000-0000-000000000001', 'Admin Prix', now(), true),
  ('d2d2d2d2-0000-0000-0000-000000000002', 'Joueur Prix', now(), false);
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('d2d2d2d2-aaaa-0000-0000-000000000001', 'priced-free-pgtap', 'Libre Prix', 'FRA', 'F', null),
  ('d2d2d2d2-aaaa-0000-0000-000000000002', 'priced-set-pgtap', 'Fixé Prix', 'FRA', 'F', 20);
-- Both ran a Diamond League: without one, no price is proposed (#2520).
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('d2d2d2d2-0000-0000-0000-0000000000e1', 'Meeting Prix', date '2025-06-01', 'diamond_league', 'results');
insert into race_history_entries (meeting_id, athlete_id, event)
select 'd2d2d2d2-0000-0000-0000-0000000000e1', id, '100m Women' from athletes where slug like 'priced-%-pgtap';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2d2d2d2-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_apply_proposed_prices('[]'::jsonb)$$, '42501', null, 'a player cannot apply');
select throws_ok($$select admin_undo_proposed_prices(gen_random_uuid())$$, '42501', null, 'a player cannot undo');

select set_config('request.jwt.claims',
  '{"sub":"d2d2d2d2-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select * from admin_apply_proposed_prices('[]'::jsonb)$$, '42501', null, 'an admin without the second factor cannot apply');

select set_config('request.jwt.claims',
  '{"sub":"d2d2d2d2-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select * from admin_apply_proposed_prices((
    select jsonb_agg(jsonb_build_object('athlete', gen_random_uuid(), 'price', 5))
    from generate_series(1, 201)))$$,
  '54000', null, 'an oversized batch is refused');
select throws_ok($$select * from admin_apply_proposed_prices(
  '[{"athlete":"d2d2d2d2-aaaa-0000-0000-000000000001","price":0}]')$$,
  '22023', null, 'a price below 1 is refused');
select throws_ok($$select * from admin_apply_proposed_prices(
  '[{"athlete":"d2d2d2d2-aaaa-0000-0000-000000000001","price":2.5}]')$$,
  '22023', null, 'a fractional price is refused');

-- An athlete who already has a price keeps it.
select is((select applied from admin_apply_proposed_prices(
  '[{"athlete":"d2d2d2d2-aaaa-0000-0000-000000000002","price":50}]')),
  0, 'a price already set is never overwritten');
select is((select manager_price from athletes where id = 'd2d2d2d2-aaaa-0000-0000-000000000002'),
  20, 'and stays as it was');

create temp table lot as
  select * from admin_apply_proposed_prices(
    '[{"athlete":"d2d2d2d2-aaaa-0000-0000-000000000001","price":7}]'::jsonb);
grant select on lot to authenticated;
select is((select applied from lot), 1, 'the free athlete is priced');
select is((select applied from admin_apply_proposed_prices(
  '[{"athlete":"d2d2d2d2-aaaa-0000-0000-000000000001","price":9}]')),
  0, 'a double send touches nobody');
select is(admin_undo_proposed_prices((select batch from lot)), 1, 'Annuler removes the batch');
select is(admin_undo_proposed_prices((select batch from lot)), 0, 'and only once');

select * from finish();
rollback;
