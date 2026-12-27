-- pgTAP (#2653): the participation of every athlete in one answer, for the back-office prices: the
-- same figures as admin_athlete_participation, for an admin only. Rolled back at the end.
begin;
select plan(5);

insert into auth.users (id, email) values
  ('dede2653-0000-0000-0000-000000000001', 'every-admin@example.test'),
  ('dede2653-0000-0000-0000-000000000002', 'every-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dede2653-0000-0000-0000-000000000001', 'Admin Toutes', now(), true),
  ('dede2653-0000-0000-0000-000000000002', 'Joueur Toutes', now(), false);
insert into athletes (id, slug, name, country_code, gender) values
  ('dede2653-0000-0000-0000-0000000000a1', 'every-participation', 'Fictive Toutes', 'FRA', 'F');
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('dede2653-0000-0000-0000-0000000000a1', '100 m', true);
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select ('dede2653-0000-0000-0000-0000000000e' || n)::uuid, 'Every ' || n,
       make_date(season_of(private.paris_today()) - n, 6, 1), 'diamond_league', 'results'
from generate_series(1, 2) n;
insert into race_history_entries (meeting_id, athlete_id, event)
select ('dede2653-0000-0000-0000-0000000000e' || n)::uuid,
       'dede2653-0000-0000-0000-0000000000a1', '100m Women'
from generate_series(1, 2) n;

select ok(not has_function_privilege('anon', 'admin_every_athlete_participation()', 'execute'),
  'a visitor cannot call the participation of every athlete');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dede2653-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok('select admin_every_athlete_participation()', '42501', null,
  'a player cannot read it');

select set_config('request.jwt.claims',
  '{"sub":"dede2653-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok('select admin_every_athlete_participation()', '42501', null,
  'an admin without the second factor cannot read it');

select set_config('request.jwt.claims',
  '{"sub":"dede2653-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select set_eq(
  $$select * from jsonb_to_recordset(admin_every_athlete_participation())
      as p(athlete_id uuid, season int, races int, scheduled int)$$,
  'select * from admin_athlete_participation(null)',
  'an admin reads the same rows as the function by athlete');
select is(
  (select count(*)::int from jsonb_array_elements(admin_every_athlete_participation()) p
   where p ->> 'athlete_id' = 'dede2653-0000-0000-0000-0000000000a1' and (p ->> 'races')::int = 1),
  2, 'both seasons of the athlete are in it');

select * from finish();
rollback;
