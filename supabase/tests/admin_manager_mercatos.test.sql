-- pgTAP: the back-office Manager mercatos (#1314): admin with a second factor only; a participant
-- is "bid", "not_yet" or "done", never an amount nor a count; rerunning the closing of a round
-- closes what is due, a second run changes nothing, and the log names the admin.
-- Rolled back at the end.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('b1314000-0000-0000-0000-000000000001', 'admin-merc@example.test'),
  ('b1314000-0000-0000-0000-000000000002', 'owner-merc@example.test'),
  ('b1314000-0000-0000-0000-000000000003', 'member-merc@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('b1314000-0000-0000-0000-000000000001', 'Admin Merc', now(), true),
  ('b1314000-0000-0000-0000-000000000002', 'Patronne Merc', now(), false),
  ('b1314000-0000-0000-0000-000000000003', 'Membre Merc', now(), false);
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('b1314000-0000-0000-0000-0000000000a1', 'merc-une', 'Merc Une', 'FRA', 'F', 10);
-- The first round ended two hours ago and the job has not closed it: a stuck round.
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('b1314000-0000-0000-0000-0000000000f1', 'Bloquee Mc', 'b1314000-0000-0000-0000-000000000002',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
   now() - interval '50 hours');
insert into manager_members (league_id, user_id) values
  ('b1314000-0000-0000-0000-0000000000f1', 'b1314000-0000-0000-0000-000000000002'),
  ('b1314000-0000-0000-0000-0000000000f1', 'b1314000-0000-0000-0000-000000000003');
insert into manager_bids (league_id, user_id, athlete_id, amount) values
  ('b1314000-0000-0000-0000-0000000000f1', 'b1314000-0000-0000-0000-000000000003',
   'b1314000-0000-0000-0000-0000000000a1', 15);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b1314000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select * from admin_manager_mercato_members('b1314000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'a player cannot read the mercato of a league');
select throws_ok($$select admin_rerun_manager_round('b1314000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'a player cannot rerun a round');

select set_config('request.jwt.claims',
  '{"sub":"b1314000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_rerun_manager_round('b1314000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'an admin without the second factor cannot rerun a round');

select set_config('request.jwt.claims',
  '{"sub":"b1314000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select pseudo, status from admin_manager_mercato_members('b1314000-0000-0000-0000-0000000000f1')$$,
  $$values ('Membre Merc', 'bid'), ('Patronne Merc', 'not_yet')$$,
  'the participants are told apart by bid or not yet, with no amount');
select is(
  (select count(*)::int from information_schema.columns
   where table_name = 'admin_manager_mercato_members' and column_name ~ 'amount|count'),
  0, 'the function has no column for an amount or a count');
select throws_ok($$select admin_rerun_manager_round('b1314000-0000-0000-0000-0000000000ff')$$,
  'P0002', null, 'an unknown league is refused');

select cmp_ok(admin_rerun_manager_round('b1314000-0000-0000-0000-0000000000f1'), '>=', 1,
  'the admin closes the round that was due');
select is(admin_rerun_manager_round('b1314000-0000-0000-0000-0000000000f1'), 0,
  'a second run closes nothing');

reset role;
select is((select count(*)::int from manager_rounds
           where league_id = 'b1314000-0000-0000-0000-0000000000f1' and round = 1), 1,
  'the round was closed once');
select is((select count(*)::int from manager_awards
           where league_id = 'b1314000-0000-0000-0000-0000000000f1'
             and athlete_id = 'b1314000-0000-0000-0000-0000000000a1'
             and user_id = 'b1314000-0000-0000-0000-000000000003'), 1,
  'the only bid won the athlete');
select is((select count(*)::int from admin_actions
           where admin_id = 'b1314000-0000-0000-0000-000000000001'
             and payload ->> 'action' = 'rerun_round'), 2,
  'each run is in the log with the admin');

select * from finish();
rollback;
