-- pgTAP (#2152): break check of v0.60.1 (fixes of the season rankings). A player who wants to read a
-- draft competition goes around the fix of #2145: their own prediction and score on the draft, a
-- slug list that mixes a published competition and a draft, a draft hidden in the previous ranking
-- of ranking_page, an admin account without its second factor, and the other security definer
-- functions that read the finals and their points (FrenchTrack, consensus). Rolled back at the end.
--
-- Not repelled yet, filed instead: frenchtrack_season, frenchtrack_challenge and event_consensus
-- show a draft (#2161). Those tests are `todo` until the fix.
begin;
select plan(17);

-- Two players and an admin; the year of a final played three days ago.
insert into auth.users (id, email) values
  ('b6061000-0000-0000-0000-000000000001', 'bc601-player@example.test'),
  ('b6061000-0000-0000-0000-000000000002', 'bc601-other@example.test'),
  ('b6061000-0000-0000-0000-000000000003', 'bc601-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b6061000-0000-0000-0000-000000000001', 'Casse601Joueur', now()),
  ('b6061000-0000-0000-0000-000000000002', 'Casse601Autre', now()),
  ('b6061000-0000-0000-0000-000000000003', 'Casse601Admin', now());
update profiles set is_admin = true where id = 'b6061000-0000-0000-0000-000000000003';
select set_config('bc601.year',
  season_of(((now() - interval '3 days') at time zone 'Europe/Paris')::date)::text, true);

-- A published competition and a draft, both played three days ago and already scored: the admin
-- prepared the draft (entries, FrenchTrack podium, points) before publishing it.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('b6061000-0000-0000-0000-0000000000c1', 'bc601-published', 'Casse 601', current_date - 3,
   current_date - 3, false),
  ('b6061000-0000-0000-0000-0000000000c2', 'bc601-draft', 'Casse 601 brouillon', current_date - 3,
   current_date - 3, true);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('b6061000-0000-0000-0000-0000000000e1', 'b6061000-0000-0000-0000-0000000000c1',
   'bc601-published-final', '100 m', 'F', 'final', now() - interval '3 days',
   now() - interval '3 days 1 hour'),
  ('b6061000-0000-0000-0000-0000000000e2', 'b6061000-0000-0000-0000-0000000000c2',
   'bc601-draft-final', '200 m', 'F', 'final', now() - interval '3 days',
   now() - interval '3 days 1 hour');

insert into athletes (id, slug, name, country_code, gender) values
  ('b6061000-0000-0000-0000-0000000000a1', 'bc601-a1', 'Athlète Casse Un', 'FRA', 'F'),
  ('b6061000-0000-0000-0000-0000000000a2', 'bc601-a2', 'Athlète Casse Deux', 'GBR', 'F'),
  ('b6061000-0000-0000-0000-0000000000a3', 'bc601-a3', 'Athlète Casse Trois', 'USA', 'F');
insert into entries (event_id, athlete_id)
select 'b6061000-0000-0000-0000-0000000000e2', a.id from athletes a where a.slug like 'bc601-a%';
insert into frenchtrack_picks (event_id, p1, p2, p3, points) values
  ('b6061000-0000-0000-0000-0000000000e2', 'b6061000-0000-0000-0000-0000000000a1',
   'b6061000-0000-0000-0000-0000000000a2', 'b6061000-0000-0000-0000-0000000000a3', 10);

-- The player's podium on the draft final (a French winner, found) and their points on both.
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('b6061000-0000-0000-0000-000000000001', 'b6061000-0000-0000-0000-0000000000e2',
   'b6061000-0000-0000-0000-0000000000c2', 'b6061000-0000-0000-0000-0000000000a1',
   'b6061000-0000-0000-0000-0000000000a2', 'b6061000-0000-0000-0000-0000000000a3');
alter table predictions enable trigger trg_prediction_lock;
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('b6061000-0000-0000-0000-000000000001', 'b6061000-0000-0000-0000-0000000000c1',
   'b6061000-0000-0000-0000-0000000000e1', 'prediction', 3, 'prediction', '{"reasons": []}'),
  ('b6061000-0000-0000-0000-000000000001', 'b6061000-0000-0000-0000-0000000000c2',
   'b6061000-0000-0000-0000-0000000000e2', 'prediction', 12, 'prediction',
   '{"reasons": [{"kind": "exact", "slot": 1}]}');

-- A visitor.
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ select my_season(array['bc601-draft']) $$, '42501', null,
  'a visitor cannot call my_season at all');
reset role;

-- The player, on the draft alone: nothing of it, not even their own podium or points.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b6061000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is(my_season(array['bc601-draft']) -> 'finals', '[]'::jsonb,
  'a player reads no final of a draft in their season');
select is(my_season(array['bc601-draft']) -> 'lines', '[]'::jsonb,
  'a player reads none of their own score lines on a draft');
select is(my_season(array['bc601-draft']) -> 'predictedEventIds', '[]'::jsonb,
  'a player reads none of their own predictions on a draft');
select is(my_season(array['bc601-draft']) -> 'frenchWinnerEventIds', '[]'::jsonb,
  'a player reads no French winner found on a draft');
select is(my_season(array['bc601-draft']) -> 'rank', 'null'::jsonb,
  'a player has no rank on a draft');

-- The player mixes the draft with a published competition (twice, to be sure).
select is(jsonb_array_length(
            my_season(array['bc601-draft', 'bc601-published', 'bc601-draft']) -> 'finals'), 1,
  'a slug list that mixes a draft and a published competition lists the published finals only');
select is((my_season(array['bc601-draft', 'bc601-published']) ->> 'points')::int, 3,
  'a slug list that mixes a draft and a published competition counts the published points only');
select is((select points from ranking_page(array['bc601-published', 'bc601-draft'],
                                           array['bc601-draft']) where is_me), 3,
  'ranking_page counts no point of a draft given among the competitions');
select is((select change from ranking_page(array['bc601-published', 'bc601-draft'],
                                           array['bc601-draft']) where is_me), null::int,
  'ranking_page gives no previous rank from a draft given as the previous ranking');

-- Another player reads the FrenchTrack challenge and the consensus of the season.
select set_config('request.jwt.claims',
  '{"sub":"b6061000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select todo('#2161: frenchtrack_season, frenchtrack_challenge and event_consensus show a draft', 3);
select is((select count(*)::int from frenchtrack_season(current_setting('bc601.year')::int)
           where event_id = 'b6061000-0000-0000-0000-0000000000e2'), 0,
  'a player reads no FrenchTrack points of a draft final in the season');
select is((select count(*)::int
           from frenchtrack_challenge('b6061000-0000-0000-0000-0000000000e2')), 0,
  'a player reads no FrenchTrack podium of a draft final');
select is((select count(*)::int
           from event_consensus('b6061000-0000-0000-0000-0000000000e2')), 0,
  'a player reads no podium predicted on a draft final');

-- An admin account without its second factor is a player.
select set_config('request.jwt.claims',
  '{"sub":"b6061000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}', true);
select is(my_season(array['bc601-draft']) -> 'finals', '[]'::jsonb,
  'an admin without the second factor reads no final of a draft');
select is((select count(*)::int from ranking_page(array['bc601-draft'])), 0,
  'an admin without the second factor reads no ranking of a draft');

-- The admin, second factor given, still reads the draft: the data above is really there.
select set_config('request.jwt.claims',
  '{"sub":"b6061000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select is(jsonb_array_length(my_season(array['bc601-draft']) -> 'finals'), 1,
  'an admin reads the final of a draft');
select is((select count(*)::int from ranking_page(array['bc601-draft'])), 1,
  'an admin reads the ranking of a draft');
reset role;

select * from finish();
rollback;
