-- pgTAP: the security definer functions that take competition slugs hide a draft (#2145, found by
-- the break check of v0.60, #1964). A player who calls my_season, ranking_page or club_ranking
-- with the slug of a draft reads nothing of it: no final, no player scored, no points. A visitor
-- neither (ranking_page, club_ranking). An admin still reads it all. Rolled back.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('d2a12145-0000-0000-0000-000000000001', 'player-2145@example.test'),
  ('d2a12145-0000-0000-0000-000000000002', 'admin-2145@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2a12145-0000-0000-0000-000000000001', 'Joueur2145', now()),
  ('d2a12145-0000-0000-0000-000000000002', 'Admin2145', now());
update profiles set is_admin = true where id = 'd2a12145-0000-0000-0000-000000000002';
insert into clubs (id, name, source, validated) values
  ('d2a12145-0000-0000-0000-0000000000b1', 'Club Brouillon', 'import', true);
update profiles set club_id = 'd2a12145-0000-0000-0000-0000000000b1'
  where id in ('d2a12145-0000-0000-0000-000000000001', 'd2a12145-0000-0000-0000-000000000002');

-- A draft with one final, already scored by the admin: 7 points for the player, 5 for the admin.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('d2a12145-0000-0000-0000-0000000000c1', 'draft-2145', 'Draft 2145 meet',
   current_date + 30, current_date + 31, true);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('d2a12145-0000-0000-0000-0000000000e1', 'd2a12145-0000-0000-0000-0000000000c1',
   'draft-2145-f-100m', '100 m', 'F', 'final', now() + interval '30 days',
   now() + interval '30 days' - interval '5 minutes');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('d2a12145-0000-0000-0000-000000000001', 'd2a12145-0000-0000-0000-0000000000c1',
   'd2a12145-0000-0000-0000-0000000000e1', 'prediction', 7, 'prediction', '{"reasons": []}'),
  ('d2a12145-0000-0000-0000-000000000002', 'd2a12145-0000-0000-0000-0000000000c1',
   'd2a12145-0000-0000-0000-0000000000e1', 'prediction', 5, 'prediction', '{"reasons": []}');

-- A visitor.
set local role anon;
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from ranking_page(array['draft-2145'])), 0,
  'a visitor reads no ranking line of a draft');
select is((select count(*)::int from club_ranking(array['draft-2145'], 1)), 0,
  'a visitor reads no club ranking of a draft');
reset role;

-- A player.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2a12145-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is(my_season(array['draft-2145']) -> 'finals', '[]'::jsonb,
  'a player reads no final of a draft in their season');
select is((my_season(array['draft-2145']) ->> 'players')::int, 0,
  'a player reads no player scored on a draft');
select is(my_season(array['draft-2145']) -> 'computedEvents', '[]'::jsonb,
  'a player reads no points per final of a draft');
select is((my_season(array['draft-2145']) ->> 'points')::int, 0,
  'a player reads none of their own points on a draft');
select is((select count(*)::int from ranking_page(array['draft-2145'])), 0,
  'a player reads no ranking line of a draft');
select is((select count(*)::int from club_ranking(array['draft-2145'], 1)), 0,
  'a player reads no club ranking of a draft');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub":"d2a12145-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(jsonb_array_length(my_season(array['draft-2145']) -> 'finals'), 1,
  'an admin reads the final of a draft in their season');
select is((my_season(array['draft-2145']) ->> 'players')::int, 2,
  'an admin reads the players scored on a draft');
select is((select count(*)::int from ranking_page(array['draft-2145'])), 2,
  'an admin reads the ranking of a draft');
select is((select players from club_ranking(array['draft-2145'], 1)), 2,
  'an admin reads the club ranking of a draft');
reset role;

select * from finish();
rollback;
