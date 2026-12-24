-- pgTAP (#1992): the big moments of the whole game. Only the admin's computation adds up the
-- evenings and publishes; a fact is kept once, its n° 1 replaced until the end of the evening;
-- every signed-in player reads them, with a league or not, never a visitor; a blocked player
-- disappears from them. Rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('d1992000-0000-0000-0000-000000000001', 'gm-one@example.test'),
  ('d1992000-0000-0000-0000-000000000002', 'gm-two@example.test'),
  ('d1992000-0000-0000-0000-000000000003', 'gm-reader@example.test'),
  ('d1992000-0000-0000-0000-000000000004', 'gm-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d1992000-0000-0000-0000-000000000001', 'GmUn1992', now(), false),
  ('d1992000-0000-0000-0000-000000000002', 'GmDeux1992', now(), false),
  ('d1992000-0000-0000-0000-000000000003', 'GmLecteur1992', now(), false),
  ('d1992000-0000-0000-0000-000000000004', 'GmAdmin1992', now(), true);
-- A season of its own (2041), with no other final scored: two evenings.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('d1992000-0000-0000-0000-0000000000c1', 'gm-1992', 'Meeting 1992', '2041-03-01', '2041-03-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('d1992000-0000-0000-0000-0000000000e1', 'd1992000-0000-0000-0000-0000000000c1', 'gm-1992-100',
   '100 m', 'F', '2041-03-01 18:00+00', '2041-03-01 17:00+00'),
  ('d1992000-0000-0000-0000-0000000000e2', 'd1992000-0000-0000-0000-0000000000c1', 'gm-1992-200',
   '200 m', 'F', '2041-03-02 18:00+00', '2041-03-02 17:00+00');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('d1992000-0000-0000-0000-000000000001', 'd1992000-0000-0000-0000-0000000000c1',
   'd1992000-0000-0000-0000-0000000000e1', 'prediction', 10, 'x', '{"reasons": []}'),
  ('d1992000-0000-0000-0000-000000000002', 'd1992000-0000-0000-0000-0000000000c1',
   'd1992000-0000-0000-0000-0000000000e1', 'prediction', 5, 'x', '{"reasons": []}'),
  ('d1992000-0000-0000-0000-000000000001', 'd1992000-0000-0000-0000-0000000000c1',
   'd1992000-0000-0000-0000-0000000000e2', 'prediction', 2, 'x', '{"reasons": []}'),
  ('d1992000-0000-0000-0000-000000000002', 'd1992000-0000-0000-0000-0000000000c1',
   'd1992000-0000-0000-0000-0000000000e2', 'prediction', 20, 'x',
   '{"reasons": [{"kind": "perfect_podium"}]}');

create function pg_temp.as_user(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_id, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

create function pg_temp.moment(p_user text, p_other text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object(
    'key', 'new_leader:2041-03-02', 'kind', 'new_leader', 'day', '2041-03-02',
    'user_id', p_user, 'other_user_id', p_other, 'data', jsonb_build_object('points', 22)))
$$;
grant execute on function pg_temp.moment(text, text) to authenticated;

-- Nobody but the admin's computation adds up or publishes; nobody reads the table.
select pg_temp.as_user('d1992000-0000-0000-0000-000000000001');
set local role authenticated;
select throws_ok($$ select admin_game_evenings('gm-1992') $$, '42501', null,
  'a player cannot add up the evenings');
select throws_ok($$ select admin_publish_game_moments('gm-1992', '{2041-03-02}', '[]') $$,
  '42501', null, 'a player cannot publish a big moment');
select throws_ok($$ select * from game_moments $$, '42501', null,
  'a player cannot read the table of the moments, which holds ids');
select throws_ok($$ insert into game_moments (key, kind, day, competition_id)
                    values ('x', 'club_leader', '2041-03-02', 'd1992000-0000-0000-0000-0000000000c1') $$,
  '42501', null, 'a player cannot write a moment');
reset role;
set local role anon;
select throws_ok($$ select * from game_moments() $$, '42501', null,
  'a visitor reads no big moment');
reset role;

-- The admin adds up each evening of the competition.
select pg_temp.as_user('d1992000-0000-0000-0000-000000000004');
set local role authenticated;
select is(jsonb_array_length(admin_game_evenings('gm-1992')), 2,
  'the competition has two evenings with a final scored');
select is((admin_game_evenings('gm-1992') -> 0 ->> 'first_of_season')::boolean, true,
  'its first evening is the first of the season');
select is(admin_game_evenings('gm-1992') -> 1 -> 'general' -> 'before' -> 0 ->> 'id',
  'd1992000-0000-0000-0000-000000000001', 'the n° 1 at the end of the evening before');
select is(admin_game_evenings('gm-1992') -> 1 -> 'general' -> 'after',
  '[{"id": "d1992000-0000-0000-0000-000000000002", "points": 25, "rank": 1},
    {"id": "d1992000-0000-0000-0000-000000000001", "points": 12, "rank": 2}]'::jsonb,
  'the first two at the end of the evening, with their points of the season');
select is(admin_game_evenings('gm-1992') -> 1 -> 'podiums' -> 0 ->> 'finders', '1',
  'the players who found the perfect podium of each final');

-- Published once per fact; its n° 1 replaced; taken out when the evening no longer tells it.
select is(admin_publish_game_moments('gm-1992', '{2041-03-02}',
  pg_temp.moment('d1992000-0000-0000-0000-000000000001', null)), 1, 'a new moment is published');
select is(admin_publish_game_moments('gm-1992', '{2041-03-02}',
  pg_temp.moment('d1992000-0000-0000-0000-000000000002', 'd1992000-0000-0000-0000-000000000001')),
  1, 'the n° 1 at the end of the evening replaces the one before');
select is(admin_publish_game_moments('gm-1992', '{2041-03-02}',
  pg_temp.moment('d1992000-0000-0000-0000-000000000002', 'd1992000-0000-0000-0000-000000000001')),
  0, 'the same fact published again changes nothing');
select throws_ok($$ select admin_publish_game_moments('gm-1992', '{2041-03-01}',
  pg_temp.moment('d1992000-0000-0000-0000-000000000002', null)) $$, '22023', null,
  'a moment outside the evenings given is refused');
reset role;
select is((select count(*)::int from game_moments where key = 'new_leader:2041-03-02'), 1,
  'one moment for the evening');

-- Any signed-in player reads it, without a league: the pseudos, never an id.
select pg_temp.as_user('d1992000-0000-0000-0000-000000000003');
set local role authenticated;
select is((select row(pseudo, other_pseudo, is_me)::text from game_moments() where key = 'new_leader:2041-03-02'),
  '(GmDeux1992,GmUn1992,f)', 'a player without a league reads the moment, not as theirs');
select pg_temp.as_user('d1992000-0000-0000-0000-000000000002');
select is((select is_me from game_moments() where key = 'new_leader:2041-03-02'), true,
  'the new n° 1 reads it as theirs');
reset role;

-- A player who withdrew from the family ranking after the publication is no longer named there
-- (#2349): neither as the n° 1 of the family, nor behind it, nor their points.
insert into player_details (profile_id, sex, disciplines, family_ranking) values
  ('d1992000-0000-0000-0000-000000000001', 'F', '{100 m}', true),
  ('d1992000-0000-0000-0000-000000000002', 'F', '{200 m}', true);
select pg_temp.as_user('d1992000-0000-0000-0000-000000000004');
set local role authenticated;
select is(admin_publish_game_moments('gm-1992', '{2041-03-02}', jsonb_build_array(
  jsonb_build_object('key', 'new_leader:2041-03-02', 'kind', 'new_leader', 'day', '2041-03-02',
    'user_id', 'd1992000-0000-0000-0000-000000000002',
    'other_user_id', 'd1992000-0000-0000-0000-000000000001',
    'data', jsonb_build_object('points', 25, 'other_points', 12)),
  jsonb_build_object('key', 'family_leader:guepard:2041-03-02', 'kind', 'family_leader',
    'day', '2041-03-02', 'animal', 'guepard', 'user_id', 'd1992000-0000-0000-0000-000000000002',
    'other_user_id', 'd1992000-0000-0000-0000-000000000001',
    'data', jsonb_build_object('points', 25, 'other_points', 12)))), 2,
  'the n° 1 of the family is published with their runner-up');
reset role;
update player_details set family_ranking = false
where profile_id = 'd1992000-0000-0000-0000-000000000001';
select pg_temp.as_user('d1992000-0000-0000-0000-000000000003');
set local role authenticated;
select is((select row(pseudo, other_pseudo, data ? 'other_points')::text from game_moments()
           where key = 'family_leader:guepard:2041-03-02'), '(GmDeux1992,,f)',
  'a runner-up who withdrew from the family ranking is not named, nor their points');
select is((select row(other_pseudo, data ->> 'other_points')::text from game_moments()
           where key = 'new_leader:2041-03-02'), '(GmUn1992,12)',
  'the general ranking still names them');
reset role;
update player_details set family_ranking = false
where profile_id = 'd1992000-0000-0000-0000-000000000002';
set local role authenticated;
select is((select count(*)::int from game_moments() where key = 'family_leader:guepard:2041-03-02'),
  0, 'the moment of a n° 1 who withdrew from the family ranking disappears');
select is((select pseudo from game_moments() where key = 'new_leader:2041-03-02'), 'GmDeux1992',
  'the n° 1 of the general ranking stays');
reset role;

-- A blocked player disappears: their moment, or their name behind the n° 1.
update profiles set blocked_at = now() where id = 'd1992000-0000-0000-0000-000000000001';
select pg_temp.as_user('d1992000-0000-0000-0000-000000000003');
set local role authenticated;
select is((select other_pseudo from game_moments() where key = 'new_leader:2041-03-02'), null,
  'a blocked runner-up is not named');
reset role;
update profiles set blocked_at = now() where id = 'd1992000-0000-0000-0000-000000000002';
set local role authenticated;
select is((select count(*)::int from game_moments() where key = 'new_leader:2041-03-02'), 0,
  'the moment of a blocked n° 1 disappears');
reset role;

select * from finish();
rollback;
