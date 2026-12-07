-- pgTAP: a predictions league ranked by athletics season, its ranking frozen once the season is
-- finished, closed and reopened by its admin (#1200).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(30);

-- Creator, two members, a newcomer, the admin of the back-office.
insert into auth.users (id, email) values
  ('5ea50000-0000-0000-0000-000000000001', 'creator-seasons@example.test'),
  ('5ea50000-0000-0000-0000-000000000002', 'ana-seasons@example.test'),
  ('5ea50000-0000-0000-0000-000000000003', 'bob-seasons@example.test'),
  ('5ea50000-0000-0000-0000-000000000004', 'newcomer-seasons@example.test'),
  ('5ea50000-0000-0000-0000-000000000005', 'admin-seasons@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('5ea50000-0000-0000-0000-000000000001', 'Createur', now(), false),
  ('5ea50000-0000-0000-0000-000000000002', 'Anaelle', now(), false),
  ('5ea50000-0000-0000-0000-000000000003', 'Bobette', now(), false),
  ('5ea50000-0000-0000-0000-000000000004', 'Nouveau', now(), false),
  ('5ea50000-0000-0000-0000-000000000005', 'Arbitre', now(), true);

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- The season now (S) and the one before (S - 1).
create temp table s (cur int, prev int);
insert into s select season_of(private.paris_today()), season_of(private.paris_today()) - 1;
grant select on s to authenticated;

-- Last June (season S - 1, over, scored) and today (season S): one event scored, one to come.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('5ea5c000-0000-0000-0000-000000000001', 'test-seasons-june', 'Juin',
   make_date((select prev from s), 6, 15), make_date((select prev from s), 6, 15)),
  ('5ea5c000-0000-0000-0000-000000000002', 'test-seasons-today', 'Aujourd''hui',
   private.paris_today(), private.paris_today()),
  ('5ea5c000-0000-0000-0000-000000000003', 'test-seasons-later', 'Plus tard',
   private.paris_today(), private.paris_today());
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('5ea5e000-0000-0000-0000-000000000001', '5ea5c000-0000-0000-0000-000000000001',
   'test-seasons-june-100m', '100 m', 'M',
   make_date((select prev from s), 6, 15) + time '18:00',
   make_date((select prev from s), 6, 15) + time '18:00'),
  ('5ea5e000-0000-0000-0000-000000000002', '5ea5c000-0000-0000-0000-000000000002',
   'test-seasons-today-400m', '400 m', 'M', now() - interval '1 hour', now() - interval '1 hour'),
  ('5ea5e000-0000-0000-0000-000000000003', '5ea5c000-0000-0000-0000-000000000002',
   'test-seasons-today-800m', '800 m', 'M', now() + interval '2 hours', now() + interval '2 hours');

-- « Deux saisons » plays both seasons; « Une saison » only last June.
insert into leagues (id, name, owner_id) values
  ('5ea51000-0000-0000-0000-000000000001', 'Deux saisons', '5ea50000-0000-0000-0000-000000000001'),
  ('5ea51000-0000-0000-0000-000000000002', 'Une saison', '5ea50000-0000-0000-0000-000000000001');
insert into league_memberships (league_id, user_id, role, joined_at)
select l, u, case when u = '5ea50000-0000-0000-0000-000000000001'::uuid then 'owner' else 'member' end::league_role,
       '2000-01-01'
from unnest(array['5ea51000-0000-0000-0000-000000000001',
                  '5ea51000-0000-0000-0000-000000000002']::uuid[]) l,
     unnest(array['5ea50000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-000000000002',
                  '5ea50000-0000-0000-0000-000000000003']::uuid[]) u;
insert into league_competitions (league_id, competition_id) values
  ('5ea51000-0000-0000-0000-000000000001', '5ea5c000-0000-0000-0000-000000000001'),
  ('5ea51000-0000-0000-0000-000000000001', '5ea5c000-0000-0000-0000-000000000002'),
  ('5ea51000-0000-0000-0000-000000000002', '5ea5c000-0000-0000-0000-000000000001');

-- Ana 10 then 5, Bob 3 then 8, every prediction added to both leagues.
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select u, e.competition_id, e.id, 'prediction', p, 'test'
from (values ('5ea50000-0000-0000-0000-000000000002'::uuid, '5ea5e000-0000-0000-0000-000000000001'::uuid, 10),
             ('5ea50000-0000-0000-0000-000000000002', '5ea5e000-0000-0000-0000-000000000002', 5),
             ('5ea50000-0000-0000-0000-000000000003', '5ea5e000-0000-0000-0000-000000000001', 3),
             ('5ea50000-0000-0000-0000-000000000003', '5ea5e000-0000-0000-0000-000000000002', 8)) v(u, ev, p)
join events e on e.id = v.ev;
insert into league_predictions (league_id, user_id, event_id)
select lc.league_id, s.user_id, s.event_id
from score_events s join league_competitions lc on lc.competition_id = s.competition_id
where s.reason = 'test';

-- 1. Two seasons in one league: two separate rankings.
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000002');
select results_eq(
  $$select user_id::text, points, rank from league_season_ranking('5ea51000-0000-0000-0000-000000000001', (select prev from s))$$,
  $$values ('5ea50000-0000-0000-0000-000000000002', 10::bigint, 1),
           ('5ea50000-0000-0000-0000-000000000003', 3::bigint, 2),
           ('5ea50000-0000-0000-0000-000000000001', 0::bigint, 3)$$,
  'the season before counts only its competitions');
select results_eq(
  $$select user_id::text, points, rank from league_season_ranking('5ea51000-0000-0000-0000-000000000001', (select cur from s))$$,
  $$values ('5ea50000-0000-0000-0000-000000000003', 8::bigint, 1),
           ('5ea50000-0000-0000-0000-000000000002', 5::bigint, 2),
           ('5ea50000-0000-0000-0000-000000000001', 0::bigint, 3)$$,
  'the season now starts again at zero and counts only its competitions');
select act_as('5ea50000-0000-0000-0000-000000000004');
select throws_ok(
  $$select * from league_season_ranking('5ea51000-0000-0000-0000-000000000001', (select cur from s))$$,
  '42501', null, 'a player outside the league does not read its ranking');

-- 2. The daily task freezes the season over, not the one running; a new scoring changes nothing.
reset role;
select is((select points from private.league_season_points('5ea51000-0000-0000-0000-000000000001', (select cur from s)) p
           where p.user_id = '5ea50000-0000-0000-0000-000000000002'),
          (select points from private.league_member_points('5ea51000-0000-0000-0000-000000000001') p
           where p.user_id = '5ea50000-0000-0000-0000-000000000002') - 10,
  'the season now keeps the points the league counted on it, the season before set aside');
select lives_ok($$ select private.freeze_league_seasons() $$, 'the daily task runs');
select is((select array_agg(season order by season) from league_season_rankings
           where league_id = '5ea51000-0000-0000-0000-000000000001'),
          array[(select prev from s)], 'only the finished season is frozen');
update score_events set points = 99
where event_id = '5ea5e000-0000-0000-0000-000000000001' and user_id = '5ea50000-0000-0000-0000-000000000003';
select lives_ok($$ select private.freeze_league_seasons() $$, 'the daily task runs again');
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000002');
select results_eq(
  $$select user_id::text, points, frozen from league_season_ranking('5ea51000-0000-0000-0000-000000000001', (select prev from s)) where rank = 1$$,
  $$values ('5ea50000-0000-0000-0000-000000000002', 10::bigint, true)$$,
  'a frozen ranking does not change after a new scoring');

-- 3. Nobody rewrites a frozen ranking, nor makes a second one for the same league and season.
select throws_ok(
  $$insert into league_season_rankings (league_id, season, standings) values ('5ea51000-0000-0000-0000-000000000001', 2001, '[]')$$,
  '42501', null, 'a player writes no frozen ranking');
select throws_ok(
  $$update league_season_rankings set standings = '[]' where league_id = '5ea51000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a player changes no frozen ranking');
reset role;
select throws_ok(
  $$update league_season_rankings set standings = '[]' where league_id = '5ea51000-0000-0000-0000-000000000001'$$,
  'FT064', null, 'a frozen ranking never changes, whoever writes');
select throws_ok(
  $$insert into league_season_rankings (league_id, season, standings) select '5ea51000-0000-0000-0000-000000000001', prev, '[]' from s$$,
  '23505', null, 'one ranking per league and season');

-- 4. No closure while an event is in progress; a member closes nothing.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('5ea5e000-0000-0000-0000-000000000004', '5ea5c000-0000-0000-0000-000000000002',
   'test-seasons-today-1500m', '1500 m', 'M', now() - interval '10 minutes', now() - interval '10 minutes');
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000001');
select throws_ok($$ select close_league('5ea51000-0000-0000-0000-000000000001') $$, 'FT062', null,
  'no closure while an event of the league is in progress');
reset role;
delete from events where id = '5ea5e000-0000-0000-0000-000000000004';
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000002');
select throws_ok($$ select close_league('5ea51000-0000-0000-0000-000000000001') $$, '42501', null,
  'a member does not close the league');

-- 5. The creator closes: the ranking of the season is frozen, the league is read only.
select act_as('5ea50000-0000-0000-0000-000000000001');
select lives_ok($$ select close_league('5ea51000-0000-0000-0000-000000000001') $$,
  'the creator closes the league');
reset role;
select ok((select closed_at is not null from leagues where id = '5ea51000-0000-0000-0000-000000000001'),
  'the league is closed');
select is((select standings -> 0 ->> 'user_id' from league_season_rankings
           where league_id = '5ea51000-0000-0000-0000-000000000001' and season = (select cur from s)),
          '5ea50000-0000-0000-0000-000000000003', 'the ranking of the season is frozen, Bob first');
select throws_ok(
  $$insert into league_predictions (league_id, user_id, event_id) values ('5ea51000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-000000000002', '5ea5e000-0000-0000-0000-000000000003')$$,
  'FT063', null, 'a closed league refuses a league prediction');
select throws_ok(
  $$insert into league_joker_plays (league_id, user_id, event_id, kind) values ('5ea51000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-000000000002', '5ea5e000-0000-0000-0000-000000000003', 'double')$$,
  'FT063', null, 'a closed league refuses a joker');
select throws_ok(
  $$insert into league_memberships (league_id, user_id) values ('5ea51000-0000-0000-0000-000000000001', '5ea50000-0000-0000-0000-000000000004')$$,
  'FT063', null, 'a closed league refuses an arrival, even written directly');
create temp table code as
  select invite_code from leagues where id = '5ea51000-0000-0000-0000-000000000001';
grant select on code to authenticated;
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000004');
select throws_ok(
  format('select join_league(%L)', (select invite_code from code)),
  'FT032', null, 'a newcomer does not join a closed league: nothing left to predict');

-- 6. Reopened in the same season: the points stay, the trophies of the closure go.
reset role;
insert into trophies (user_id, season, kind, metal, league_id, league_name, animal)
select '5ea50000-0000-0000-0000-000000000003', cur, 'league', 'gold',
       '5ea51000-0000-0000-0000-000000000001', 'Deux saisons', null from s;
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000002');
select throws_ok($$ select reopen_league('5ea51000-0000-0000-0000-000000000001') $$, '42501', null,
  'a member does not reopen the league');
select act_as('5ea50000-0000-0000-0000-000000000005');
select lives_ok($$ select reopen_league('5ea51000-0000-0000-0000-000000000001') $$,
  'the admin of the app reopens the league');
reset role;
select is((select count(*) from trophies where league_id = '5ea51000-0000-0000-0000-000000000001'),
  0::bigint, 'the trophies of the closure are taken back');
select is((select array_agg(season) from league_season_rankings
           where league_id = '5ea51000-0000-0000-0000-000000000001'),
          array[(select prev from s)],
  'the ranking of the season running is no longer frozen, the season over stays');
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000002');
select results_eq(
  $$select user_id::text, points, frozen from league_season_ranking('5ea51000-0000-0000-0000-000000000001', (select cur from s)) where rank = 1$$,
  $$values ('5ea50000-0000-0000-0000-000000000003', 8::bigint, false)$$,
  'the season takes back with its points');

-- 7. Closed in a season now over, relaunched: a ranking at zero, the old one untouched.
reset role;
select private.freeze_league_seasons();
update leagues set closed_at = make_date((select prev from s), 6, 20)
where id = '5ea51000-0000-0000-0000-000000000002';
create temp table before_relaunch as
  select standings from league_season_rankings
  where league_id = '5ea51000-0000-0000-0000-000000000002' and season = (select prev from s);
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000001');
select lives_ok($$ select reopen_league('5ea51000-0000-0000-0000-000000000002') $$,
  'the creator relaunches the league for the new season');
select is((select sum(points) from league_season_ranking('5ea51000-0000-0000-0000-000000000002', (select cur from s))),
  0::numeric, 'the new season starts at zero');
reset role;
select is((select standings from league_season_rankings
           where league_id = '5ea51000-0000-0000-0000-000000000002' and season = (select prev from s)),
          (select standings from before_relaunch), 'the ranking of the season over is untouched');

-- 8. A competition added to a closed league reopens it.
set local role authenticated;
select act_as('5ea50000-0000-0000-0000-000000000001');
select close_league('5ea51000-0000-0000-0000-000000000001');
reset role;
insert into league_competitions (league_id, competition_id, added_at)
values ('5ea51000-0000-0000-0000-000000000001', '5ea5c000-0000-0000-0000-000000000003', now());
select ok((select closed_at is null from leagues where id = '5ea51000-0000-0000-0000-000000000001'),
  'adding a competition reopens the league');

select * from finish();
rollback;
