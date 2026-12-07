-- pgTAP: the game pulse of the back-office dashboard (#1293). admin_game_pulse() returns counts
-- only, to an admin only; its helpers are closed to every client. The local database holds other
-- data (seed, demo): the counts are compared before and after this test's own rows, never
-- expected exactly. Rolled back at the end.
begin;
select plan(16);

select ok(not has_function_privilege('anon', 'admin_game_pulse()', 'execute'),
  'a visitor cannot call admin_game_pulse');
select ok(not has_function_privilege('authenticated',
  'private.active_players(timestamptz, timestamptz)', 'execute'),
  'a player cannot call private.active_players');
select ok(not has_function_privilege('authenticated', 'private.evening_turnout(date)', 'execute'),
  'a player cannot call private.evening_turnout');

insert into auth.users (id, email) values
  ('b1293000-0000-0000-0000-000000000001', 'admin-pulse@example.test'),
  ('b1293000-0000-0000-0000-000000000002', 'player-pulse@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at) values
  ('b1293000-0000-0000-0000-000000000001', 'Admin Pouls', now(), true, now() - interval '30 days'),
  ('b1293000-0000-0000-0000-000000000002', 'Joueur Pouls', now(), false,
   now() - interval '30 days');

-- A final that started a second ago: the last evening is today.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('b1293000-0000-0000-0000-0000000000c1', 'pulse-test', 'Pouls', current_date, current_date);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('b1293000-0000-0000-0000-0000000000e1', 'b1293000-0000-0000-0000-0000000000c1', 'pulse-100m',
   '100 m', 'F', 'final', now() - interval '1 second', now() - interval '1 second');
insert into athletes (id, slug, name, country_code, gender) values
  ('b1293000-0000-0000-0000-0000000000a1', 'pulse-une', 'Pouls Une', 'FRA', 'F'),
  ('b1293000-0000-0000-0000-0000000000a2', 'pulse-deux', 'Pouls Deux', 'FRA', 'F'),
  ('b1293000-0000-0000-0000-0000000000a3', 'pulse-trois', 'Pouls Trois', 'FRA', 'F');
insert into entries (event_id, athlete_id)
select 'b1293000-0000-0000-0000-0000000000e1', id from athletes
where id::text like 'b1293000-%';

-- A player is refused.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b1293000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_game_pulse()$$, '42501', null,
  'a player cannot read the game pulse');

-- An admin reads one row of counts.
select set_config('request.jwt.claims',
  '{"sub":"b1293000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*) from admin_game_pulse()), 1::bigint, 'an admin reads one row of counts');
-- The same admin, the temporary tables written by the test's own role.
reset role;
create temp table pulse_before as select * from admin_game_pulse();
select ok((select evening_finals >= 1 from pulse_before), 'the final of the evening counts');

-- A new player signs up, predicts the final, creates a league and joins a Manager mercato.
insert into auth.users (id, email) values
  ('b1293000-0000-0000-0000-000000000003', 'new-pulse@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b1293000-0000-0000-0000-000000000003', 'Nouveau Pouls', now());
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('b1293000-0000-0000-0000-000000000003', 'b1293000-0000-0000-0000-0000000000e1',
   'b1293000-0000-0000-0000-0000000000c1', 'b1293000-0000-0000-0000-0000000000a1',
   'b1293000-0000-0000-0000-0000000000a2', 'b1293000-0000-0000-0000-0000000000a3');
alter table predictions enable trigger trg_prediction_lock;
insert into leagues (name, owner_id) values ('Ligue Pouls', 'b1293000-0000-0000-0000-000000000003');
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('b1293000-0000-0000-0000-0000000000f1', 'Mercato Pouls', 'b1293000-0000-0000-0000-000000000003',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
   now() - interval '1 hour');
insert into manager_members (league_id, user_id) values
  ('b1293000-0000-0000-0000-0000000000f1', 'b1293000-0000-0000-0000-000000000003');

create temp table pulse_after as select * from admin_game_pulse();

select is((select a.evening_predictors - b.evening_predictors from pulse_after a, pulse_before b),
  1::bigint, 'the new predictor played the last evening');
select is((select a.evening_players - b.evening_players from pulse_after a, pulse_before b),
  1::bigint, 'the new predictor counts among the active players of the evening');
select is((select a.evening_predictions - b.evening_predictions from pulse_after a, pulse_before b),
  1::bigint, 'the prediction counts among those of the evening');
select is((select a.new_week - b.new_week from pulse_after a, pulse_before b), 1::bigint,
  'the new player counts among the new players of the week');
select is((select a.active_week - b.active_week from pulse_after a, pulse_before b), 1::bigint,
  'the new player counts among the active players of the week');
select is((select a.new_prior_week - b.new_prior_week from pulse_after a, pulse_before b),
  0::bigint, 'the new player does not count in the prior week');
select is((select a.leagues_week - b.leagues_week from pulse_after a, pulse_before b), 1::bigint,
  'the league counts among those created this week');
select is((select a.manager_teams - b.manager_teams from pulse_after a, pulse_before b), 1::bigint,
  'the Manager team counts');
select is((select a.mercatos_open - b.mercatos_open from pulse_after a, pulse_before b), 1::bigint,
  'the open mercato counts');
select ok((select evening_predictors <= evening_players and prior_predictors <= prior_players
           from pulse_after),
  'the predictors of an evening are never more than its players');

select * from finish();
rollback;
