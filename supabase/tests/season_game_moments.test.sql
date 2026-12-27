-- pgTAP (#1992): the moments of the end of the season (podium and club of the season). Only the
-- draw of the trophies (an admin) adds up the season and publishes; a fact is kept once per
-- season; the computation of an evening never takes them out; a player reads pseudos and points,
-- never an id; a blocked player leaves the podium already published. Rolled back at the end.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('d1993000-0000-0000-0000-000000000001', 'sgm-one@example.test'),
  ('d1993000-0000-0000-0000-000000000002', 'sgm-two@example.test'),
  ('d1993000-0000-0000-0000-000000000003', 'sgm-three@example.test'),
  ('d1993000-0000-0000-0000-000000000004', 'sgm-blocked@example.test'),
  ('d1993000-0000-0000-0000-000000000005', 'sgm-reader@example.test'),
  ('d1993000-0000-0000-0000-000000000006', 'sgm-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin, blocked_at) values
  ('d1993000-0000-0000-0000-000000000001', 'SgmUn1993', now(), false, null),
  ('d1993000-0000-0000-0000-000000000002', 'SgmDeux1993', now(), false, null),
  ('d1993000-0000-0000-0000-000000000003', 'SgmTrois1993', now(), false, null),
  ('d1993000-0000-0000-0000-000000000004', 'SgmBloque1993', now(), false, now()),
  ('d1993000-0000-0000-0000-000000000005', 'SgmLecteur1993', now(), false, null),
  ('d1993000-0000-0000-0000-000000000006', 'SgmAdmin1993', now(), true, null);
-- A season of its own (2043): one competition, one final.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('d1993000-0000-0000-0000-0000000000c1', 'sgm-1993', 'Meeting 1993', '2043-03-01', '2043-03-01');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('d1993000-0000-0000-0000-0000000000e1', 'd1993000-0000-0000-0000-0000000000c1', 'sgm-1993-100',
   '100 m', 'F', '2043-03-01 18:00+00', '2043-03-01 17:00+00');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select u.id::uuid, 'd1993000-0000-0000-0000-0000000000c1', 'd1993000-0000-0000-0000-0000000000e1',
       'prediction', u.points, 'x', '{"reasons": []}'
from (values ('d1993000-0000-0000-0000-000000000001', 30),
             ('d1993000-0000-0000-0000-000000000002', 20),
             ('d1993000-0000-0000-0000-000000000003', 10),
             ('d1993000-0000-0000-0000-000000000004', 50)) as u(id, points);

create function pg_temp.as_user(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

create function pg_temp.podium(p_season int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object(
    'key', 'season_podium:' || p_season, 'kind', 'season_podium', 'day', '2043-09-30',
    'data', jsonb_build_object('podium', jsonb_build_array(
      jsonb_build_object('user_id', 'd1993000-0000-0000-0000-000000000001', 'points', 30, 'rank', 1),
      jsonb_build_object('user_id', 'd1993000-0000-0000-0000-000000000002', 'points', 20, 'rank', 2)))))
$$;
grant execute on function pg_temp.podium(int) to authenticated;

-- Nobody but an admin adds up the season or publishes it.
select pg_temp.as_user('d1993000-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok($$ select admin_game_season(2043) $$, '42501', null,
  'a player cannot add up the season');
select throws_ok($$ select admin_publish_season_moments(2043, pg_temp.podium(2043)) $$, '42501',
  null, 'a player cannot publish the podium of the season');
reset role;
set local role anon;
select throws_ok($$ select admin_game_season(2043) $$, '42501', null,
  'a visitor cannot add up the season');
reset role;

-- The admin adds up the season: its first three, without the blocked player.
select pg_temp.as_user('d1993000-0000-0000-0000-000000000006');
set local role authenticated;
select is(admin_game_season(2043) -> 'podium',
  '[{"id": "d1993000-0000-0000-0000-000000000001", "points": 30, "rank": 1},
    {"id": "d1993000-0000-0000-0000-000000000002", "points": 20, "rank": 2},
    {"id": "d1993000-0000-0000-0000-000000000003", "points": 10, "rank": 3}]'::jsonb,
  'the podium of the season: its first three, a blocked player left out');

-- Published once per season; refused for another season.
select is(admin_publish_season_moments(2043, pg_temp.podium(2043)), 1,
  'the podium of the season is published');
select is(admin_publish_season_moments(2043, pg_temp.podium(2043)), 0,
  'drawn again, it changes nothing');
select throws_ok($$ select admin_publish_season_moments(2043, pg_temp.podium(2044)) $$, '22023',
  null, 'a moment of another season is refused');
-- The computation of points of an evening on the same day keeps it.
select is(admin_publish_game_moments('sgm-1993', '{2043-09-30}', '[]'), 0,
  'an evening with no moment on the last day of the season publishes nothing');
reset role;
select is((select count(*)::int from game_moments where key = 'season_podium:2043'), 1,
  'the computation of an evening on the last day of the season keeps it');

-- Any signed-in player reads it: pseudos and points, never an id.
select pg_temp.as_user('d1993000-0000-0000-0000-000000000005');
set local role authenticated;
select is((select row(competition_slug, season, is_me)::text from game_moments()
           where key = 'season_podium:2043'),
  '(,2043,f)', 'a player off the podium reads it, with no competition, not as theirs');
select is((select podium -> 0 ->> 'pseudo' from game_moments() where key = 'season_podium:2043'),
  'SgmUn1993', 'the podium gives the pseudos');
select ok((select (podium::text || data::text) not like '%d1993000%' from game_moments()
           where key = 'season_podium:2043'), 'the podium never gives an id');
select pg_temp.as_user('d1993000-0000-0000-0000-000000000002');
select is((select row(is_me, (podium -> 1 ->> 'is_me'))::text from game_moments()
           where key = 'season_podium:2043'), '(t,true)', 'a player on the podium reads it as theirs');
reset role;

-- A blocked player leaves the podium already published.
update profiles set blocked_at = now() where id = 'd1993000-0000-0000-0000-000000000001';
select pg_temp.as_user('d1993000-0000-0000-0000-000000000005');
set local role authenticated;
select is((select podium from game_moments() where key = 'season_podium:2043'),
  (select jsonb_build_array(jsonb_build_object('pseudo', 'SgmDeux1993', 'bib_number', p.bib_number,
            'bib_color', p.bib_color, 'outfit', p.outfit, 'points', 20, 'rank', 2, 'is_me', false))
   from profiles p where p.id = 'd1993000-0000-0000-0000-000000000002'),
  'a blocked player disappears from the podium already published');
reset role;

select * from finish();
rollback;
