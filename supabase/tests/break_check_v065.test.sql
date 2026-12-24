-- pgTAP: v0.65 break check (#2274). Replays, at the lowest level, the attacks on the milestone that
-- its own tests leave out: give a league a sixth joker or turn it public by writing the tables
-- directly, change the jokers once the league was handed over, read the new jokers offered to the
-- creator (#2043); read the vestiaire of a league one is not in (#1989); find a deleted player or a
-- competition back in draft in the big moments of the game (#1992); send HTML in a suggestion
-- (#2097).
--   Players: 1 creator, 2 member, 3 outsider, 4 admin, 5 and 6 named by a big moment. Rolled back.
begin;
select plan(19);

insert into auth.users (id, email)
select ('b0650000-0000-0000-0000-00000000000' || n)::uuid, 'bc065-' || n || '@example.test'
from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('b0650000-0000-0000-0000-00000000000' || n)::uuid, 'Casseur 65 ' || n, now()
from generate_series(1, 6) n;
update profiles set is_admin = true where id = 'b0650000-0000-0000-0000-000000000004';

-- A coming competition, nothing locked yet: the jokers of its leagues can still change.
insert into competitions (id, slug, name, starts_on, ends_on)
values ('b0650000-0000-0000-0000-0000000000c1', 'bc065', 'Casse 65', current_date + 10,
        current_date + 11);
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
values ('b0650000-0000-0000-0000-0000000000c1', 'bc065-100m-f', '100 m', 'F', 'final',
        now() + interval '10 days', now() + interval '10 days' - interval '5 minutes');

create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', 'b0650000-0000-0000-0000-00000000000' || p_n,
                      'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(int) to authenticated;

-- Player 1 creates a private league with the Classique set; player 2 joins it.
create temp table made (league uuid);
grant all on made to authenticated;
select pg_temp.as_user(1);
insert into made select league_id from create_league('Casse 65', array['bc065']);
insert into league_members (league_id, user_id, role)
select league, 'b0650000-0000-0000-0000-000000000002', 'member' from made;

create function pg_temp.league() returns uuid language sql as $$ select league from made $$;
grant execute on function pg_temp.league() to authenticated;
create function pg_temp.jokers() returns int language sql security definer as $$
  select count(*)::int from league_jokers where league_id = (select league from made)
$$;
grant execute on function pg_temp.jokers() to authenticated;

-- 1. #2043: the tables stay closed, even to the creator --------------------------------------
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$ insert into league_jokers (league_id, kind) values (pg_temp.league(), 'chrono') $$,
  '42501', null, 'the creator cannot add a sixth joker by writing the table');
select throws_ok($$ delete from league_jokers where league_id = pg_temp.league() $$,
  '42501', null, 'nor take the jokers out of the table');
do $$ begin
  update leagues set is_public = true, jokers_seen_at = now() where id = pg_temp.league();
exception when insufficient_privilege then null;
end $$;
reset role;
select is((select is_public from leagues where id = pg_temp.league()), false,
  'nor turn the league public to keep a sabotage between strangers');
select is(pg_temp.jokers(), 5, 'the league keeps its 5 jokers');

-- The new jokers offered to the creator: nobody else reads them.
set local role authenticated;
select pg_temp.as_user(2);
select is(league_new_jokers(pg_temp.league()), '{}'::text[],
  'a member who is not the creator is offered no new joker');
select pg_temp.as_user(3);
select throws_ok($$ select league_new_jokers(pg_temp.league()) $$, '42501', null,
  'a player outside the league cannot ask for its new jokers');
select is((select count(*)::int from league_jokers where league_id = pg_temp.league()), 0,
  'nor read its jokers other than through its code');

-- The creator changes the cards: the feed tells the members.
select pg_temp.as_user(1);
select lives_ok($$ select set_league_jokers(pg_temp.league(),
  array['sabotage', 'mirror', 'double', 'all_or_nothing', 'chrono']) $$,
  'the creator changes the jokers before the first lock');

-- 2. #1989: the vestiaire of a league is read by its members only ------------------------------
select is((select count(*)::int from league_feed(pg_temp.league())), 1,
  'the creator reads the change in the vestiaire');
select pg_temp.as_user(3);
select is((select count(*)::int from league_feed(pg_temp.league())), 0,
  'a player outside the league reads nothing of its vestiaire');
select is((select count(*)::int from league_moments where league_id = pg_temp.league()), 0,
  'nor counts its moments by reading the table');

-- Handed over, the league changes hands for its jokers too.
select pg_temp.as_user(1);
select transfer_league(pg_temp.league(), 'b0650000-0000-0000-0000-000000000002');
select throws_ok($$ select set_league_jokers(pg_temp.league(),
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider']) $$, '42501', null,
  'the former creator no longer changes the jokers once the league is handed over');
select pg_temp.as_user(2);
select lives_ok($$ select set_league_jokers(pg_temp.league(),
  array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider']) $$,
  'the new creator does');
reset role;

-- 3. #1992: a deleted player and a draft leave the big moments --------------------------------
insert into competitions (id, slug, name, starts_on, ends_on)
values ('b0650000-0000-0000-0000-0000000000c2', 'bc065-gm', 'Casse 65 moments', '2043-03-01',
        '2043-03-02');
set local role authenticated;
select pg_temp.as_user(4);
select admin_publish_game_moments('bc065-gm', '{2043-03-01,2043-03-02}', jsonb_build_array(
  jsonb_build_object('key', 'new_leader:2043-03-01', 'kind', 'new_leader', 'day', '2043-03-01',
                     'user_id', 'b0650000-0000-0000-0000-000000000005',
                     'other_user_id', 'b0650000-0000-0000-0000-000000000006',
                     'data', jsonb_build_object('points', 12, 'other_points', 8)),
  jsonb_build_object('key', 'new_leader:2043-03-02', 'kind', 'new_leader', 'day', '2043-03-02',
                     'user_id', 'b0650000-0000-0000-0000-000000000001',
                     'data', jsonb_build_object('points', 20))));
reset role;

delete from auth.users where id = 'b0650000-0000-0000-0000-000000000006';
set local role authenticated;
select pg_temp.as_user(3);
select is((select other_pseudo from game_moments() where key = 'new_leader:2043-03-01'), null,
  'a runner-up who deleted their account is no longer named');
reset role;

delete from auth.users where id = 'b0650000-0000-0000-0000-000000000005';
set local role authenticated;
select is((select count(*)::int from game_moments() where key = 'new_leader:2043-03-01'), 0,
  'the moment of a n° 1 who deleted their account disappears');
select is((select count(*)::int from game_moments() where key = 'new_leader:2043-03-02'), 1,
  'the moment of the competition shows while it is published');
reset role;

update competitions set is_draft = true where slug = 'bc065-gm';
set local role authenticated;
select is((select count(*)::int from game_moments() where key like 'new_leader:2043-%'), 0,
  'a competition back in draft takes its big moments away');
select pg_temp.as_user(4);
select is(admin_game_evenings('bc065-gm'), '[]'::jsonb,
  'and the computation adds up no evening of a draft');

-- 4. #2097: a suggestion is plain text ---------------------------------------------------------
select pg_temp.as_user(3);
select send_suggestion('idea', '<script>alert(1)</script> une idée', '/ligues/x?nom=<b>');
select is((select body from suggestions), '<script>alert(1)</script> une idée',
  'HTML in a suggestion is stored as typed, never turned into markup (React escapes it)');
reset role;

select * from finish();
rollback;
