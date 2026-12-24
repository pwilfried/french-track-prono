-- pgTAP: the rewards pages of the back-office (#1315). Only an admin reads the trophy roll, the
-- badge levels and the candidates; the Témoin d'or is picked among the team, logged, and an
-- account already set waits for the next season, unless « Corriger une erreur ».
begin;
select plan(20);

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
select throws_ok($$select * from admin_trophy_leagues(2031)$$, '42501', null, 'a player cannot read the leagues of the roll');
select throws_ok($$select * from admin_trophy_witness_pending()$$, '42501', null, 'a player cannot read the account waiting');
select throws_ok($$select * from admin_trophy_witness_candidates()$$, '42501', null, 'a player cannot read the candidates');
select throws_ok($$select admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000001')$$, '42501', null, 'a player cannot pick the witness');

select pg_temp.as_user('7b0f0000-0000-0000-0000-000000000001');
select is((select count(*)::int from admin_trophy_witness_candidates() where id::text like '7b0f0000%'), 2,
  'the candidates are the team only');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000002'), 'not_team',
  'a player account is not a candidate');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000001'), 'saved', 'the first pick is saved');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000003'), 'pending',
  'a change waits for the next season');
select is(admin_trophy_witness(), 'Arbitre Rewards', 'the current account stays for this season');
select results_eq($$select pseudo, from_season from admin_trophy_witness_pending()$$,
  $$values ('Bob Rewards'::text, season_of((now() at time zone 'Europe/Paris')::date) + 1)$$,
  'the account waiting is shown with the season it starts');
select is(admin_trophy_facts(season_of((now() at time zone 'Europe/Paris')::date) + 1) ->> 'witness_id',
  '7b0f0000-0000-0000-0000-000000000003', 'the draw of the next season takes the account waiting');
select is(admin_trophy_facts(season_of((now() at time zone 'Europe/Paris')::date)) ->> 'witness_id',
  '7b0f0000-0000-0000-0000-000000000001', 'the draw of this season keeps the current account');
select is(admin_pick_trophy_witness('7b0f0000-0000-0000-0000-000000000003', true), 'saved',
  'a correction changes it at once');
select is((select count(*)::int from admin_trophy_witness_pending()), 0,
  'a correction drops the account waiting');
select is((select count(*)::int from admin_actions where action = 'set_trophy_witness'
           and admin_id = '7b0f0000-0000-0000-0000-000000000001'), 3, 'each change is logged');
reset role;
insert into trophies (user_id, season, kind, metal, league_id, league_name) values
  ('7b0f0000-0000-0000-0000-000000000002', 2031, 'league', 'gold', '7b0f0000-0000-0000-0000-0000000000a1', 'Ligue A'),
  ('7b0f0000-0000-0000-0000-000000000003', 2031, 'league', 'gold', '7b0f0000-0000-0000-0000-0000000000b2', 'Ligue B');
set local role authenticated;
select pg_temp.as_user('7b0f0000-0000-0000-0000-000000000001');
select results_eq($$select pseudo from admin_trophy_roll(2031, '7b0f0000-0000-0000-0000-0000000000a1')$$,
  $$values ('Ana Rewards'::text)$$, 'the roll narrows to one league');
select is((select count(*)::int from admin_trophy_leagues(2031)
           where league_id::text like '7b0f0000%'), 2, 'the leagues of the roll are listed');
select ok(exists (select 1 from admin_badge_levels() where badge_code = 'chasseur'),
  'an admin reads the badge levels');

select * from finish();
rollback;
