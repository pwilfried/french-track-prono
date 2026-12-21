-- pgTAP: the minimum of players of the club ranking (#1321). Everyone reads it (3 by default);
-- only an admin of the app sets it, from 2 to 10, with a line in the admin log. A club to
-- validate stays hidden from the other players (clubs_read).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('c1a50000-0000-0000-0000-000000000001', 'admin-clubmin@example.test'),
  ('c1a50000-0000-0000-0000-000000000002', 'ana-clubmin@example.test'),
  ('c1a50000-0000-0000-0000-000000000003', 'ben-clubmin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c1a50000-0000-0000-0000-000000000001', 'Arbitre Club', now(), true),
  ('c1a50000-0000-0000-0000-000000000002', 'Ana Club', now(), false),
  ('c1a50000-0000-0000-0000-000000000003', 'Ben Club', now(), false);
insert into clubs (id, name, source, validated, created_by) values
  ('c1a5c000-0000-0000-0000-000000000001', 'Club Cache Test', 'player', false,
   'c1a50000-0000-0000-0000-000000000002');

set local role anon;
select results_eq('select min_players::int from club_ranking_settings', $$values (3)$$,
  'a visitor reads the minimum: 3 by default');
select is((select count(*)::int from clubs where name = 'Club Cache Test'), 0,
  'a visitor does not see a club to validate');
select throws_ok('select admin_set_club_min_players(4)', '42501', null,
  'a visitor cannot set the minimum');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "c1a50000-0000-0000-0000-000000000003", "role": "authenticated", "aal": "aal2"}', true);
select is((select count(*)::int from clubs where name = 'Club Cache Test'), 0,
  'another player does not see a club to validate');
select throws_ok('select admin_set_club_min_players(4)', '42501', null,
  'a player cannot set the minimum');

select set_config('request.jwt.claims',
  '{"sub": "c1a50000-0000-0000-0000-000000000002", "role": "authenticated", "aal": "aal2"}', true);
select is((select count(*)::int from clubs where name = 'Club Cache Test'), 1,
  'the player who typed the club sees it');

select set_config('request.jwt.claims',
  '{"sub": "c1a50000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select throws_ok('select admin_set_club_min_players(1)', '22023', null, 'one player is refused');
select throws_ok('select admin_set_club_min_players(11)', '22023', null, 'eleven players are refused');
select lives_ok('select admin_set_club_min_players(5)', 'the admin sets the minimum');
select results_eq('select min_players::int from club_ranking_settings', $$values (5)$$,
  'the new minimum is read back');
select is(
  (select payload from admin_actions
   where action = 'set_club_min_players' and admin_id = 'c1a50000-0000-0000-0000-000000000001'),
  '{"from": {"minPlayers": 3}, "to": {"minPlayers": 5}}'::jsonb,
  'the admin log keeps the minimum before and after');

select * from finish();
rollback;
