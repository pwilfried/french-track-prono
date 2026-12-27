-- pgTAP (#1265): the participation that prices a Manager athlete, and the suggested prices applied
-- at once. Only an admin reads the participation or applies the prices; prices are whole and
-- bounded; an athlete bought in a league still running keeps their price, one bought in a league
-- that is over does not, and the admin reads which are kept; one line in the Historique. Rolled back at the end.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('cdcdcd20-0000-0000-0000-000000000001', 'admin@example.test'),
  ('cdcdcd20-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cdcdcd20-0000-0000-0000-000000000001', 'Admin', now()),
  ('cdcdcd20-0000-0000-0000-000000000002', 'Joueuse', now());
update profiles set is_admin = true where id = 'cdcdcd20-0000-0000-0000-000000000001';
-- Three sprinters of the 100 m: one bought in a league still running, one free, one bought in a
-- league that is over.
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('cdcdcd20-0000-0000-0000-0000000000a1', 'cote-achetee', 'Achetée Fictive', 'FRA', 'F', 5),
  ('cdcdcd20-0000-0000-0000-0000000000a2', 'cote-libre', 'Libre Fictive', 'FRA', 'F', 5),
  ('cdcdcd20-0000-0000-0000-0000000000a3', 'cote-finie', 'Finie Fictive', 'FRA', 'F', 5);
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('cdcdcd20-0000-0000-0000-0000000000a1', '100 m', true),
  ('cdcdcd20-0000-0000-0000-0000000000a2', '100 m', true),
  ('cdcdcd20-0000-0000-0000-0000000000a3', '100 m', true);
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('cdcdcd20-0000-0000-0000-0000000000c1', 'cote-a-venir', 'À venir',
   (now() at time zone 'Europe/Paris')::date + 30, (now() at time zone 'Europe/Paris')::date + 31),
  ('cdcdcd20-0000-0000-0000-0000000000c2', 'cote-passee', 'Passée',
   (now() at time zone 'Europe/Paris')::date - 400, (now() at time zone 'Europe/Paris')::date - 399);
insert into manager_leagues (id, name, owner_id, rules, competition_ids) values
  ('cdcdcd20-0000-0000-0000-0000000000f1', 'En cours', 'cdcdcd20-0000-0000-0000-000000000002',
   '{"budget": 100}', '{cdcdcd20-0000-0000-0000-0000000000c1}'),
  ('cdcdcd20-0000-0000-0000-0000000000f2', 'Finie', 'cdcdcd20-0000-0000-0000-000000000002',
   '{"budget": 100}', '{cdcdcd20-0000-0000-0000-0000000000c2}');
insert into manager_members (league_id, user_id) values
  ('cdcdcd20-0000-0000-0000-0000000000f1', 'cdcdcd20-0000-0000-0000-000000000002'),
  ('cdcdcd20-0000-0000-0000-0000000000f2', 'cdcdcd20-0000-0000-0000-000000000002');
insert into manager_rounds (league_id, round, ends_at) values
  ('cdcdcd20-0000-0000-0000-0000000000f1', 1, now() - interval '2 hours'),
  ('cdcdcd20-0000-0000-0000-0000000000f2', 1, now() - interval '400 days');
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  ('cdcdcd20-0000-0000-0000-0000000000f1', 'cdcdcd20-0000-0000-0000-0000000000a1',
   'cdcdcd20-0000-0000-0000-000000000002', 10, 1),
  ('cdcdcd20-0000-0000-0000-0000000000f2', 'cdcdcd20-0000-0000-0000-0000000000a3',
   'cdcdcd20-0000-0000-0000-000000000002', 10, 1);
-- Two classed meetings of 2025 with the 100 m of women on the programme: the first sprinter ran
-- one, the second ran both, the third none (a Diamond League of 2023 makes them eligible, #2520).
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('cdcdcd20-0000-0000-0000-0000000000e1', 'Meeting fictif 1', date '2025-06-01', 'diamond_league', 'results'),
  ('cdcdcd20-0000-0000-0000-0000000000e2', 'Meeting fictif 2', date '2025-07-01', 'tour_gold', 'results'),
  ('cdcdcd20-0000-0000-0000-0000000000e3', 'Meeting local', date '2025-07-15', 'other', 'results'),
  ('cdcdcd20-0000-0000-0000-0000000000e4', 'Meeting fictif 4', date '2023-06-01', 'diamond_league', 'results');
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('cdcdcd20-0000-0000-0000-0000000000e1', 'cdcdcd20-0000-0000-0000-0000000000a1', '100m Women'),
  ('cdcdcd20-0000-0000-0000-0000000000e1', 'cdcdcd20-0000-0000-0000-0000000000a2', '100m Women'),
  ('cdcdcd20-0000-0000-0000-0000000000e2', 'cdcdcd20-0000-0000-0000-0000000000a2', '100m Women'),
  ('cdcdcd20-0000-0000-0000-0000000000e3', 'cdcdcd20-0000-0000-0000-0000000000a2', '100m Women'),
  ('cdcdcd20-0000-0000-0000-0000000000e4', 'cdcdcd20-0000-0000-0000-0000000000a3', '100m Women');

select ok((select rules -> 'pricing' ? 'curve' and not rules -> 'pricing' ? 'grid' from manager_rules),
  'the curve replaces the price grid in the Manager rules');

set local role authenticated;
-- A player.
select set_config('request.jwt.claims',
  '{"sub":"cdcdcd20-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_athlete_participation(null)$$,
  '42501', null, 'a player cannot read the participation');
select throws_ok($$select * from admin_manager_pricing_season()$$,
  '42501', null, 'a player cannot read the pricing season');
select throws_ok($$select * from admin_apply_manager_prices('[{"athlete":"cdcdcd20-0000-0000-0000-0000000000a2","price":40}]')$$,
  '42501', null, 'a player cannot apply the suggested prices');
select throws_ok($$select * from admin_frozen_manager_athletes()$$,
  '42501', null, 'a player cannot read the frozen athletes');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"cdcdcd20-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select races, scheduled from admin_athlete_participation('cdcdcd20-0000-0000-0000-0000000000a1')
    where season = 2025$$,
  $$values (1, 2)$$,
  'one race of the two classed meetings where the 100 m of women was on the programme');
select results_eq(
  $$select races, scheduled from admin_athlete_participation('cdcdcd20-0000-0000-0000-0000000000a2')
    where season = 2025$$,
  $$values (2, 2)$$,
  'a meeting of level other counts neither as a race nor on the programme');
select results_eq(
  $$select races, scheduled from admin_athlete_participation('cdcdcd20-0000-0000-0000-0000000000a3')
    where season = 2025$$,
  $$values (0, 2)$$,
  'an athlete who ran none of them still has the competitions on the programme');
select is(
  (select count(distinct athlete_id)::int from admin_athlete_participation(null)
   where athlete_id in ('cdcdcd20-0000-0000-0000-0000000000a1', 'cdcdcd20-0000-0000-0000-0000000000a2',
                        'cdcdcd20-0000-0000-0000-0000000000a3')),
  3, 'every athlete is read at once when none is named');
select is((select current_season from admin_manager_pricing_season()),
  season_of((now() at time zone 'Europe/Paris')::date), 'the pricing reads the current season');

select results_eq(
  $$select athlete_id from admin_frozen_manager_athletes()
    where athlete_id in ('cdcdcd20-0000-0000-0000-0000000000a1', 'cdcdcd20-0000-0000-0000-0000000000a2',
                         'cdcdcd20-0000-0000-0000-0000000000a3')$$,
  $$values ('cdcdcd20-0000-0000-0000-0000000000a1'::uuid)$$,
  'only the athlete bought in a league still running is frozen');

select throws_ok($$select * from admin_apply_manager_prices('[{"athlete":"cdcdcd20-0000-0000-0000-0000000000a2","price":0}]')$$,
  '22023', null, 'a price of 0 is refused');
select throws_ok($$select * from admin_apply_manager_prices('[{"athlete":"cdcdcd20-0000-0000-0000-0000000000a2","price":2.5}]')$$,
  '22023', null, 'a price with cents is refused');
select throws_ok($$select * from admin_apply_manager_prices('{"athlete":"cdcdcd20-0000-0000-0000-0000000000a2"}')$$,
  '22023', null, 'prices that are not a list are refused');

select results_eq(
  $$select updated, frozen from admin_apply_manager_prices('[
      {"athlete":"cdcdcd20-0000-0000-0000-0000000000a1","price":30},
      {"athlete":"cdcdcd20-0000-0000-0000-0000000000a2","price":20},
      {"athlete":"cdcdcd20-0000-0000-0000-0000000000a3","price":10}]')$$,
  $$values (2, 1)$$,
  'the admin applies the prices; an athlete bought in a league still running is kept');
select is((select manager_price from athletes where id = 'cdcdcd20-0000-0000-0000-0000000000a1'),
  5, 'an athlete bought in a league still running keeps their price');
select results_eq(
  $$select manager_price from athletes
    where id in ('cdcdcd20-0000-0000-0000-0000000000a2', 'cdcdcd20-0000-0000-0000-0000000000a3')
    order by slug$$,
  $$values (10), (20)$$,
  'a free athlete and one bought in a league that is over get the new price');
select is(
  (select jsonb_array_length(payload) from admin_actions
   where action = 'apply_manager_prices' order by at desc limit 1),
  2, 'one line in the Historique lists the prices applied');

select * from finish();
rollback;
