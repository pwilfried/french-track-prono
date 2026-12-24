-- pgTAP: v0.65.1 break check (#2350). Replays, at the lowest level, the attacks on the fixes of the
-- milestone that their own tests leave out: stay named in the big moments of a family by leaving it
-- through the disciplines rather than the agreement, read one's own withdrawn moment, find the
-- points or the podium of a hidden runner-up in the data (#2349); keep the 9 jokers of a league made
-- before v0.65, or 6, or a twice-given card, by calling the database without the form (#2353).
--   Players: 1 n° 1 of the family, 2 runner-up, 3 reader, 4 admin, 5 member of the league.
--   Rolled back.
begin;
select plan(14);

insert into auth.users (id, email)
select ('b0651000-0000-0000-0000-00000000000' || n)::uuid, 'bc0651-' || n || '@example.test'
from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('b0651000-0000-0000-0000-00000000000' || n)::uuid, 'Casseur 651 ' || n, now()
from generate_series(1, 5) n;
update profiles set is_admin = true where id = 'b0651000-0000-0000-0000-000000000004';

create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', 'b0651000-0000-0000-0000-00000000000' || p_n,
                      'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(int) to authenticated;

-- 1. #2349: the big moment of a family names only who agreed to its ranking -------------------
insert into competitions (id, slug, name, starts_on, ends_on)
values ('b0651000-0000-0000-0000-0000000000c1', 'bc0651-gm', 'Casse 651 moments', '2044-03-01',
        '2044-03-01');
insert into player_details (profile_id, sex, disciplines, family_ranking) values
  ('b0651000-0000-0000-0000-000000000001', 'F', '{100 m}', true),
  ('b0651000-0000-0000-0000-000000000002', 'F', '{200 m}', true);

set local role authenticated;
select pg_temp.as_user(4);
select admin_publish_game_moments('bc0651-gm', '{2044-03-01}', jsonb_build_array(
  jsonb_build_object('key', 'family_leader:guepard:2044-03-01', 'kind', 'family_leader',
    'day', '2044-03-01', 'animal', 'guepard', 'user_id', 'b0651000-0000-0000-0000-000000000001',
    'other_user_id', 'b0651000-0000-0000-0000-000000000002',
    'data', jsonb_build_object('points', 30, 'other_points', 21))));
reset role;

create function pg_temp.moment() returns text language sql as $$
  select row(pseudo, other_pseudo, data ?| array['other_points', 'podium'])::text
  from game_moments() where key = 'family_leader:guepard:2044-03-01'
$$;
grant execute on function pg_temp.moment() to authenticated;

-- The runner-up leaves the sprint for the 1500 m, still agreeing: out of the family, unnamed.
update player_details set disciplines = '{1500 m}'
where profile_id = 'b0651000-0000-0000-0000-000000000002';
set local role authenticated;
select pg_temp.as_user(3);
select is(pg_temp.moment(), '("Casseur 651 1",,f)',
  'a runner-up who left the family by the disciplines is not named, nor their points');
reset role;

-- The n° 1 leaves the family the same way: the moment goes, for others and for them.
update player_details set disciplines = '{1500 m}'
where profile_id = 'b0651000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.as_user(3);
select is(pg_temp.moment(), null,
  'the moment of a n° 1 who left the family by the disciplines disappears');
reset role;

update player_details set disciplines = '{100 m}', family_ranking = false
where profile_id = 'b0651000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.as_user(1);
select is(pg_temp.moment(), null,
  'the n° 1 who withdrew does not read their moment either: it is not theirs to keep');
reset role;

-- They agree again: the moment comes back, as they come back in the ranking of the family.
update player_details set family_ranking = true
where profile_id = 'b0651000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.as_user(3);
select is(pg_temp.moment(), '("Casseur 651 1",,f)',
  'a n° 1 who agrees again is named again, still without the runner-up out of the family');
reset role;

-- A visitor still reads nothing.
set local role anon;
select throws_ok($$ select * from game_moments() $$, '42501', null,
  'a visitor cannot call the big moments');
select throws_ok($$ select * from private.family_ranking_animals() $$, '42501', null,
  'nor read who agreed to the ranking of a family');
reset role;

-- 2. #2353: a league made before v0.65 keeps 5 jokers only through the database ---------------
insert into competitions (id, slug, name, starts_on, ends_on)
values ('b0651000-0000-0000-0000-0000000000c2', 'bc0651', 'Casse 651', current_date + 10,
        current_date + 11);
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
values ('b0651000-0000-0000-0000-0000000000c2', 'bc0651-100m-f', '100 m', 'F', 'final',
        now() + interval '10 days', now() + interval '10 days' - interval '5 minutes');

create temp table made (league uuid);
grant all on made to authenticated;
set local role authenticated;
select pg_temp.as_user(1);
insert into made select league_id from create_league('Casse 651', array['bc0651']);
reset role;
insert into league_members (league_id, user_id, role)
select league, 'b0651000-0000-0000-0000-000000000005', 'member' from made;

-- As before v0.65: the league has every joker of the game.
delete from league_jokers where league_id = (select league from made);
insert into league_jokers (league_id, kind)
select (select league from made), kind from jokers where game = 'predictions';

create function pg_temp.league() returns uuid language sql as $$ select league from made $$;
grant execute on function pg_temp.league() to authenticated;
create function pg_temp.jokers() returns int language sql security definer as $$
  select count(*)::int from league_jokers where league_id = (select league from made)
$$;
grant execute on function pg_temp.jokers() to authenticated;
-- Five active jokers of the game, and all of them.
create function pg_temp.five() returns text[] language sql security definer as $$
  select array_agg(kind order by position) from (
    select kind, position from jokers where game = 'predictions' and active
    order by position limit 5) j
$$;
grant execute on function pg_temp.five() to authenticated;
create function pg_temp.every() returns text[] language sql security definer as $$
  select array_agg(kind order by position) from jokers where game = 'predictions'
$$;
grant execute on function pg_temp.every() to authenticated;

select ok(pg_temp.jokers() > 5, 'the league made before v0.65 starts with more than 5 jokers');

set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$ select set_league_jokers(pg_temp.league(), pg_temp.every()) $$, 'FT087', null,
  'the creator cannot save the old jokers again without the form');
select throws_ok($$ select set_league_jokers(pg_temp.league(),
  pg_temp.five() || (select kind from unnest(pg_temp.every()) kind
                     where kind <> all(pg_temp.five()) limit 1)) $$, 'FT087', null,
  'nor keep 6');
select throws_ok($$ select set_league_jokers(pg_temp.league(),
  (pg_temp.five())[1:4] || (pg_temp.five())[1]) $$, 'FT087', null,
  'nor give a card twice to reach 5');
select pg_temp.as_user(5);
select throws_ok($$ select set_league_jokers(pg_temp.league(), pg_temp.five()) $$, '42501', null,
  'a member who is not the creator cannot cut the jokers to 5');
select is(pg_temp.jokers(), (select count(*)::int from jokers where game = 'predictions'),
  'the refused calls leave the league as it was');
select pg_temp.as_user(1);
select lives_ok($$ select set_league_jokers(pg_temp.league(), pg_temp.five()) $$,
  'the creator keeps 5 jokers');
reset role;
select is(pg_temp.jokers(), 5, 'the league then has exactly 5 jokers');

select * from finish();
rollback;
