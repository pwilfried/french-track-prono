-- pgTAP: the season of the game (#1225). season_of() follows the cutover (1 October by default);
-- only an admin of the app moves it, with a line in the admin log; a player cannot; the trophies
-- already drawn keep their season; the trophy facts take the leagues of the athletics season.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('5ea50000-0000-0000-0000-000000000001', 'admin-season@example.test'),
  ('5ea50000-0000-0000-0000-000000000002', 'ana-season@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('5ea50000-0000-0000-0000-000000000001', 'Arbitre Saison', now(), true),
  ('5ea50000-0000-0000-0000-000000000002', 'Ana Saison', now(), false);
-- A trophy of the 2026 season, drawn when the season was the calendar year.
insert into trophies (user_id, season, kind, metal) values
  ('5ea50000-0000-0000-0000-000000000002', 2026, 'general', 'gold');
-- A league whose last competition is a cross of mid-October: the season depends on the cutover.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('5ea5c000-0000-0000-0000-000000000001', 'cross-saison-2036', 'Cross Saison',
   '2036-10-18', '2036-10-18');
insert into leagues (id, name, owner_id) values
  ('5ea51000-0000-0000-0000-000000000001', 'Ligue Saison', '5ea50000-0000-0000-0000-000000000002');
insert into league_members (league_id, user_id, role) values
  ('5ea51000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-000000000002', 'owner');
insert into league_competitions (league_id, competition_id) values
  ('5ea51000-0000-0000-0000-000000000001', '5ea5c000-0000-0000-0000-000000000001');

select is(season_of('2026-09-30'), 2026, '30 September belongs to the season ending that summer');
select is(season_of('2026-10-01'), 2027, '1 October opens the next season');
select is(season_of('2027-02-21'), 2027, 'a February indoor meeting is in the season of October');

-- A visitor reads the cutover.
set local role anon;
select results_eq('select cutover_month::int, cutover_day::int from season_settings',
  $$values (10, 1)$$, 'a visitor reads the cutover: 1 October by default');
-- season_of() is for the security definer readers and players only (function_rights.test.sql).
select throws_ok($$select season_of('2026-10-01')$$, '42501', null,
  'a visitor does not call season_of() directly');

-- A player cannot move it.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "5ea50000-0000-0000-0000-000000000002", "role": "authenticated", "aal": "aal2"}', true);
select throws_ok('select admin_set_season_cutover(11, 1)', '42501', null,
  'a player cannot move the cutover');
select throws_ok('update season_settings set cutover_month = 11 where id', '42501', null,
  'a player cannot write the setting directly either');

-- The admin moves it.
select set_config('request.jwt.claims',
  '{"sub": "5ea50000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select throws_ok('select admin_set_season_cutover(9, 31)', '22023', null,
  'a day that does not exist is refused');
select throws_ok('select admin_set_season_cutover(3, 1)', '22023', null,
  'a cutover in the first half of the year is refused');
select is(
  (select jsonb_agg(l -> 'id') from jsonb_array_elements(admin_trophy_facts(2037) -> 'leagues') l),
  '["5ea51000-0000-0000-0000-000000000001"]'::jsonb,
  'a league ending with an October cross belongs to the next season');
select lives_ok('select admin_set_season_cutover(11, 1)', 'the admin moves the cutover');
select is(season_of('2026-10-15'), 2026, 'the season follows the new cutover');
select is(season_of('2026-11-01'), 2027, 'and opens on the new day');
select is(
  (select payload from admin_actions
   where action = 'set_season_cutover' and admin_id = '5ea50000-0000-0000-0000-000000000001'),
  '{"from": {"month": 10, "day": 1}, "to": {"month": 11, "day": 1}}'::jsonb,
  'the admin log keeps the cutover before and after');
select is(
  (select jsonb_agg(l -> 'id') from jsonb_array_elements(admin_trophy_facts(2036) -> 'leagues') l),
  '["5ea51000-0000-0000-0000-000000000001"]'::jsonb,
  'the trophy facts follow the cutover: the October cross is back in the season before');

reset role;
select results_eq(
  $$select season, kind from trophies where user_id = '5ea50000-0000-0000-0000-000000000002'$$,
  $$values (2026, 'general')$$,
  'the trophies already drawn keep their season');

select * from finish();
rollback;
