-- pgTAP: a participant leaves a Manager league before its mercato (#1983). Their place frees up,
-- their drafts go, they no longer read the league, and they come back with the code. Nobody
-- leaves for another, the creator does not leave, nobody leaves once the mercato is open, and a
-- second tap does nothing. Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email)
select ('a1983a19-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'q' || n || '@example.test'
from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a1983a19-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Partant ' || n, now()
from generate_series(1, 4) n;

insert into competitions (slug, name, starts_on, ends_on)
select 'leave-' || n, 'Saison ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'leave-%';
insert into athletes (id, slug, name, country_code, gender, manager_price)
values ('a1983a19-0000-0000-0000-00000000a001', 'leave-athlete', 'Athlète Partant', 'FRA', 'F', 10);

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'a1983a19-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('a1983a19-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
grant execute on function pg_temp.player(int) to authenticated;

-- Player 1 creates a private league; players 2 and 3 join it with the code.
set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Ligue des Partants', false,
  (select array_agg(id order by starts_on) from competitions where slug like 'leave-%'));
reset role;
create temp table t_league as select id, invite_code from manager_leagues
where name = 'Ligue des Partants';
grant select on t_league to authenticated;
create function pg_temp.league() returns uuid language sql as $$ select id from t_league $$;
grant execute on function pg_temp.league() to authenticated;
create function pg_temp.code() returns text language sql as $$ select invite_code from t_league $$;
grant execute on function pg_temp.code() to authenticated;
create function pg_temp.members() returns int language sql as $$
  select count(*)::int from manager_members where league_id = pg_temp.league()
$$;
set local role authenticated;
select pg_temp.as_player(2);
select join_manager_league(pg_temp.code());
select pg_temp.as_player(3);
select join_manager_league(pg_temp.code());
reset role;
-- Player 2 has a draft of a bid, waiting for the mercato.
insert into manager_drafts (league_id, user_id, athlete_id, amount)
values (pg_temp.league(), pg_temp.player(2), 'a1983a19-0000-0000-0000-00000000a001', 10);

-- Rights.
select ok(not has_function_privilege('anon', 'leave_manager_league(uuid)', 'execute'),
  'a visitor cannot call leave_manager_league');
select ok(not has_function_privilege('public', 'leave_manager_league(uuid)', 'execute'),
  'public cannot call leave_manager_league');
select ok(has_function_privilege('authenticated', 'leave_manager_league(uuid)', 'execute'),
  'a signed-in player can call leave_manager_league');

-- Not signed in.
set local role authenticated;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok($$ select leave_manager_league(pg_temp.league()) $$, '42501', null,
  'nobody leaves without being signed in');

-- Player 4, not in it, cannot take player 2 out: the call only ever reads auth.uid().
select pg_temp.as_player(4);
select lives_ok($$ select leave_manager_league(pg_temp.league()) $$,
  'a player not in the league leaving it does nothing');
reset role;
select is(pg_temp.members(), 3, 'a stranger leaving takes nobody out');

-- The creator does not leave: they delete the league (#1985).
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok($$ select leave_manager_league(pg_temp.league()) $$, '2BP01', null,
  'the creator cannot leave their league');

-- Player 2 leaves, twice.
select pg_temp.as_player(2);
select lives_ok($$ select leave_manager_league(pg_temp.league()) $$,
  'a participant leaves before the mercato');
select lives_ok($$ select leave_manager_league(pg_temp.league()) $$,
  'leaving a second time does nothing');
select is((select count(*)::int from manager_leagues where id = pg_temp.league()), 0,
  'the player gone no longer reads the league');
select is((select count(*)::int from manager_members where league_id = pg_temp.league()), 0,
  'the player gone no longer reads its participants');
reset role;
select is(pg_temp.members(), 2, 'the place of the player gone frees up');
select is((select count(*)::int from manager_drafts where league_id = pg_temp.league()
           and user_id = pg_temp.player(2)), 0, 'the drafts of the player gone go');

-- They come back with the code, as a newcomer.
set local role authenticated;
select pg_temp.as_player(2);
select is(join_manager_league(pg_temp.code()), pg_temp.league(),
  'the player gone comes back with the code');
reset role;
select is(pg_temp.members(), 3, 'the player back takes a place again');

-- Once the mercato is open, nobody leaves: they get replaced (#1984).
update manager_leagues set mercato_opened_at = now() where id = pg_temp.league();
set local role authenticated;
select pg_temp.as_player(3);
select throws_ok($$ select leave_manager_league(pg_temp.league()) $$, 'FT015', null,
  'nobody leaves once the mercato is open');
reset role;
select is(pg_temp.members(), 3, 'the participants stay once the mercato is open');

select * from finish();
rollback;
