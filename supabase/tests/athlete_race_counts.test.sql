-- pgTAP (#1264): the races of an athlete by season and level. Only an admin sets the race level of
-- a competition, imports a meeting of the past, corrects a count or handles a proposed PB; results
-- replace a start list, never the other way round; counts and corrections are bounded; a merge
-- keeps the races. Rolled back at the end.
begin;
select plan(28);

insert into auth.users (id, email) values
  ('cdcdcd10-0000-0000-0000-000000000001', 'admin@example.test'),
  ('cdcdcd10-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cdcdcd10-0000-0000-0000-000000000001', 'Admin', now()),
  ('cdcdcd10-0000-0000-0000-000000000002', 'Joueuse', now());
update profiles set is_admin = true where id = 'cdcdcd10-0000-0000-0000-000000000001';
insert into athletes (id, slug, name, country_code, gender) values
  ('cdcdcd10-0000-0000-0000-0000000000a1', 'courses-sprinteuse', 'Sprinteuse Fictive', 'FRA', 'F'),
  ('cdcdcd10-0000-0000-0000-0000000000a2', 'courses-sauteuse', 'Sauteuse Fictive', 'FRA', 'F'),
  ('cdcdcd10-0000-0000-0000-0000000000a3', 'courses-doublon', 'Sprinteuse Fictiv', 'FRA', 'F');
-- A competition of the game this season, with the sprinter entered.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('cdcdcd10-0000-0000-0000-0000000000c1', 'courses-meeting-du-jeu', 'Meeting du jeu',
   (now() at time zone 'Europe/Paris')::date, (now() at time zone 'Europe/Paris')::date);
insert into competition_athletes (competition_id, athlete_id) values
  ('cdcdcd10-0000-0000-0000-0000000000c1', 'cdcdcd10-0000-0000-0000-0000000000a1');

select is((select race_level from competitions where id = 'cdcdcd10-0000-0000-0000-0000000000c1'),
  'other', 'a competition does not count by default');
-- The race counts are the admin's (#1915).
select set_config('request.jwt.claims',
  '{"sub":"cdcdcd10-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')),
  0, 'a competition of level other does not count');

set local role authenticated;
-- A player.
select set_config('request.jwt.claims',
  '{"sub":"cdcdcd10-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_competition_race_level('cdcdcd10-0000-0000-0000-0000000000c1', 'diamond_league')$$,
  '42501', null, 'a player cannot set the race level of a competition');
select throws_ok($$select admin_save_race_meeting(null, 'Meeting fictif', date '2025-06-01', 'diamond_league', 'results',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","event":"100m Women"}]', '[]')$$,
  '42501', null, 'a player cannot import a meeting');
select throws_ok($$select admin_set_athlete_race_count('cdcdcd10-0000-0000-0000-0000000000a1', 2025, 'diamond_league', 3)$$,
  '42501', null, 'a player cannot correct a count');
select throws_ok($$select admin_dismiss_record_proposal('cdcdcd10-0000-0000-0000-0000000000a1', '100 m', 'pr')$$,
  '42501', null, 'a player cannot handle a proposed record');
select throws_ok($$select * from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'a player cannot read the race counts with the corrections');
select is((select count(*)::int from race_history_meetings), 0, 'a player reads no meeting');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"cdcdcd10-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_competition_race_level('cdcdcd10-0000-0000-0000-0000000000c1', 'local')$$,
  '22023', null, 'an unknown race level is refused');
select lives_ok($$select admin_set_competition_race_level('cdcdcd10-0000-0000-0000-0000000000c1', 'diamond_league')$$,
  'the admin sets the race level of a competition');
select is((select game from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')
           where race_level = 'diamond_league'),
  1, 'the competitions of the game count the athletes entered, this season');

-- A start list of a past meeting: the sprinter runs two events, the jumper one.
select lives_ok($$select admin_save_race_meeting(null, 'Meeting fictif', date '2025-06-01', 'diamond_league', 'start_list',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","event":"100m Women"},
      {"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","event":"200m Women"},
      {"athlete":"cdcdcd10-0000-0000-0000-0000000000a2","event":"Long Jump Women"},
      {"athlete":"cdcdcd10-0000-0000-0000-0000000000ff","event":"100m Women"}]',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","discipline":"100 m","kind":"pr","mark":"10.92"},
      {"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","discipline":"Course en sac","kind":"sb","mark":"1"}]')$$,
  'the admin imports the start list of a meeting');
select is((select history from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')
           where season = 2025 and race_level = 'diamond_league'),
  1, 'two events of one meeting count one race');
select is((select count(*)::int from race_history_entries), 3,
  'an athlete unknown to the catalogue is skipped');
select is((select mark from athlete_record_proposals
           where athlete_id = 'cdcdcd10-0000-0000-0000-0000000000a1' and kind = 'pr'),
  '10.92', 'the PB read in the file is proposed, in a known discipline only');
select is((select count(*)::int from athlete_records
           where athlete_id = 'cdcdcd10-0000-0000-0000-0000000000a1'),
  0, 'nothing is written on the athlete without the admin');

-- The results of the same meeting replace the start list: the jumper withdrew.
select lives_ok($$select admin_save_race_meeting(null, 'meeting FICTIF', date '2025-06-01', 'diamond_league', 'results',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","event":"100m Women"}]', '[]')$$,
  'the admin imports the results of the same meeting');
select is((select count(*)::int from race_history_meetings), 1, 'still one meeting');
select is((select count(*)::int from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a2')),
  0, 'a withdrawal no longer counts');
select throws_ok($$select admin_save_race_meeting(null, 'Meeting fictif', date '2025-06-01', 'diamond_league', 'start_list',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a2","event":"100m Women"}]', '[]')$$,
  'FT077', null, 'a start list does not replace results');
select throws_ok($$select admin_save_race_meeting(null, repeat('x', 121), date '2025-06-01', 'diamond_league', 'results',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a1","event":"100m"}]', '[]')$$,
  '22023', null, 'a name too long is refused');
select throws_ok($$select admin_save_race_meeting(null, 'Vide', date '2025-06-01', 'diamond_league', 'results', '[]', '[]')$$,
  '22023', null, 'an empty list is refused');

-- Corrections: bounded from 0 to 30, kept apart.
select throws_ok($$select admin_set_athlete_race_count('cdcdcd10-0000-0000-0000-0000000000a1', 2025, 'diamond_league', 31)$$,
  '22023', null, 'more than 30 races is refused');
select lives_ok($$select admin_set_athlete_race_count('cdcdcd10-0000-0000-0000-0000000000a1', 2025, 'diamond_league', 4)$$,
  'the admin corrects a count');
select is((select history || '+' || adjustment from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')
           where season = 2025 and race_level = 'diamond_league'),
  '1+3', 'the correction is kept apart from the count');

-- A merge keeps the races of the duplicate.
select lives_ok($$select admin_save_race_meeting(null, 'Autre meeting', date '2025-07-01', 'championship', 'results',
    '[{"athlete":"cdcdcd10-0000-0000-0000-0000000000a3","event":"100m Women"}]', '[]')$$,
  'the duplicate runs another meeting');
select lives_ok($$select admin_merge_athlete('cdcdcd10-0000-0000-0000-0000000000a3', 'cdcdcd10-0000-0000-0000-0000000000a1')$$,
  'the admin merges the duplicate');
select is((select history from athlete_race_counts('cdcdcd10-0000-0000-0000-0000000000a1')
           where season = 2025 and race_level = 'championship'),
  1, 'a merge keeps the races of the duplicate');

select * from finish();
rollback;
