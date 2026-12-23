-- pgTAP: the creator deletes a Manager league before its mercato (#1985). The other participants
-- read it once, the league leaves their lists, its code no longer works, and nothing of another
-- league goes. Nobody deletes it for the creator, nobody once the mercato is open, nobody signed
-- out, and a second tap does nothing. Rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email)
select ('a1985a19-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'd' || n || '@example.test'
from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a1985a19-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Effaceur ' || n, now()
from generate_series(1, 4) n;

insert into competitions (slug, name, starts_on, ends_on)
select 'delete-' || n, 'Saison ' || n, current_date + 30 + 7 * n, current_date + 30 + 7 * n
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'delete-%';
insert into athletes (id, slug, name, country_code, gender, manager_price)
values ('a1985a19-0000-0000-0000-00000000a001', 'delete-athlete', 'Athlète Effacé', 'FRA', 'F', 10);

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'a1985a19-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('a1985a19-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
grant execute on function pg_temp.player(int) to authenticated;

-- Player 1 creates « Ligue à effacer » (players 2 and 3 join it with the code); player 4 creates
-- « Ligue qui reste », which player 2 joins too.
set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Ligue à effacer', false,
  (select array_agg(id order by starts_on) from competitions where slug like 'delete-%'));
select pg_temp.as_player(4);
select create_manager_league('Ligue qui reste', false,
  (select array_agg(id order by starts_on) from competitions where slug like 'delete-%'));
reset role;
create temp table t_league as select name, id, invite_code from manager_leagues
where name in ('Ligue à effacer', 'Ligue qui reste');
grant select on t_league to authenticated;
create function pg_temp.league(p_name text default 'Ligue à effacer') returns uuid
language sql as $$ select id from t_league where name = p_name $$;
grant execute on function pg_temp.league(text) to authenticated;
create function pg_temp.code(p_name text default 'Ligue à effacer') returns text
language sql as $$ select invite_code from t_league where name = p_name $$;
grant execute on function pg_temp.code(text) to authenticated;
create function pg_temp.present(p_name text default 'Ligue à effacer') returns boolean
language sql as $$ select exists (select 1 from manager_leagues where id = pg_temp.league(p_name)) $$;
set local role authenticated;
select pg_temp.as_player(2);
select join_manager_league(pg_temp.code());
select join_manager_league(pg_temp.code('Ligue qui reste'));
select pg_temp.as_player(3);
select join_manager_league(pg_temp.code());
reset role;
-- Player 2 has a draft of a bid in each league.
insert into manager_drafts (league_id, user_id, athlete_id, amount)
values (pg_temp.league(), pg_temp.player(2), 'a1985a19-0000-0000-0000-00000000a001', 10),
       (pg_temp.league('Ligue qui reste'), pg_temp.player(2),
        'a1985a19-0000-0000-0000-00000000a001', 10);

-- Rights.
select ok(not has_function_privilege('anon', 'delete_manager_league(uuid)', 'execute'),
  'a visitor cannot call delete_manager_league');
select ok(not has_function_privilege('public', 'delete_manager_league(uuid)', 'execute'),
  'public cannot call delete_manager_league');
select ok(has_function_privilege('authenticated', 'delete_manager_league(uuid)', 'execute'),
  'a signed-in player can call delete_manager_league');

-- Not signed in.
set local role authenticated;
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok($$ select delete_manager_league(pg_temp.league()) $$, '42501', null,
  'nobody deletes a league without being signed in');

-- Another participant, or a stranger, does not delete it.
select pg_temp.as_player(2);
select throws_ok($$ select delete_manager_league(pg_temp.league()) $$, '42501', null,
  'a participant who did not create the league cannot delete it');
select pg_temp.as_player(4);
select throws_ok($$ select delete_manager_league(pg_temp.league()) $$, '42501', null,
  'a player not in the league cannot delete it');
reset role;
select ok(pg_temp.present(), 'the league stays when someone else tries to delete it');

-- Once the mercato is open, even the creator does not delete it.
update manager_leagues set mercato_opened_at = now() where id = pg_temp.league();
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok($$ select delete_manager_league(pg_temp.league()) $$, 'FT015', null,
  'the creator cannot delete the league once the mercato is open');
reset role;
select ok(pg_temp.present(), 'the league stays once the mercato is open');
update manager_leagues set mercato_opened_at = null where id = pg_temp.league();

-- The creator deletes it, twice.
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok($$ select delete_manager_league(pg_temp.league()) $$,
  'the creator deletes the league before the mercato');
select lives_ok($$ select delete_manager_league(pg_temp.league()) $$,
  'deleting a second time does nothing');
reset role;
select ok(not pg_temp.present(), 'the league is gone');
select is((select count(*)::int from manager_drafts where league_id = pg_temp.league()), 0,
  'the drafts of the league go with it');

-- The other participants read it once; the creator does not.
select is((select array_agg(profile_id order by profile_id) from club_notices
           where kind = 'manager_league_deleted' and club_name = 'Ligue à effacer'),
  array[pg_temp.player(2), pg_temp.player(3)],
  'every other participant is told, the creator is not');
set local role authenticated;
select pg_temp.as_player(3);
select is((select count(*)::int from club_notices where kind = 'manager_league_deleted'), 1,
  'a participant reads the notice of the deleted league');
select is((select count(*)::int from manager_members where user_id = pg_temp.player(3)), 0,
  'the deleted league leaves the lists of its participants');
select is(join_manager_league(pg_temp.code()), null,
  'the code of the deleted league no longer works');
reset role;

-- Nothing of the other league goes.
select is((select count(*)::int from manager_members where league_id = pg_temp.league('Ligue qui reste')),
  2, 'the participants of another league stay');
select is((select count(*)::int from manager_drafts where league_id = pg_temp.league('Ligue qui reste')),
  1, 'the drafts of another league stay');

select * from finish();
rollback;
