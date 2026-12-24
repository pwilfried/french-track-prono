-- pgTAP: the rewards pages of the back-office (#1315). Only an admin reads the trophy roll, the
-- badge levels and the candidates; the Témoin d'or is picked among the team, logged, and an
-- account already set changes only with « Corriger une erreur ».
begin;
select plan(11);

insert into auth.users (id, email) values
  ('7b0f0000-0000-0000-0000-000000000001', 'admin-rewards@example.test'),
  ('7b0f0000-0000-0000-0000-000000000002', 'ana-rewards@example.test'),
  ('7b0f0000-0000-0000-0000-000000000003', 'bob-rewards@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('7b0f0000-0000-0000-0000-000000000001', 'Arbitre Rewards', now(), true),
  ('7b0f0000-0000-0000-0000-000000000002', 'Ana Rewards', now(), false),
  ('7b0f0000-0000-0000-0000-000000000003', 'Bob Rewards', now(), true);
update trophy_settings set witness_id = null;

create function pg_temp.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated', 'aal', 'aal2')::text, true);
end $$;
grant execute on function pg_temp.as_user(uuid) to authenticated, anon;

set local role authenticated;
select pg_temp.as_user('7b0f0000-0000-0000-0000-000000000002');
select throws_ok($$select * from admin_trophy_roll(2031)$$, '42501', null, 'a player cannot read the roll');
select throws_ok($$select * from admin_badge_levels()$$, '42501', null, 'a player cannot read the badge levels');
select throws_ok($$select * from admin_trophy_witness_candidates()$$, '42501', null, 'a player cannot read the candidates');
select throws_ok($$select admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000001')$$, '42501', null, 'a player cannot pick the witness');

select pg_temp.as_user('7b0f0000-0000-0000-0000-000000000001');
select is((select count(*)::int from admin_trophy_witness_candidates() where id::text like '7b0f0000%'), 2,
  'the candidates are the team only');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000002'), 'not_team',
  'a player account is not a candidate');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000001'), 'saved', 'the first pick is saved');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000003'), 'season_running',
  'a change waits for the next season');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000003', true), 'saved',
  'a correction changes it at once');
select is((select count(*)::int from admin_actions where action = 'set_trophy_witness'
           and admin_id = '7b0f0000-0000-0000-0000-000000000001'), 2, 'each change is logged');
select ok(exists (select 1 from admin_badge_levels() where badge_code = 'chasseur'),
  'an admin reads the badge levels');

select * from finish();
rollback;
