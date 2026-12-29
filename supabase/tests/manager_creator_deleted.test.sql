-- pgTAP: the creator of a Manager league deletes their account (#2953). The league stays for the
-- others and goes to its oldest participant neither suspended nor idle, or to the oldest one when
-- there is none; alone in it, the league goes. Same result by the player, by an admin and by the
-- purge of inactive accounts. Rolled back at the end.
begin;
select plan(20);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a2953a29-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.l(n int) returns uuid language sql immutable as $$
  select ('12953000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'session_id', pg_temp.p(n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int) to authenticated;
create function pg_temp.owner_of(n int) returns uuid language sql as $$
  select owner_id from manager_leagues where id = pg_temp.l(n)
$$;
create function pg_temp.members_of(n int) returns uuid[] language sql as $$
  select array_agg(user_id order by user_id) from manager_members where league_id = pg_temp.l(n)
$$;

-- 1, 7 and 8 create leagues; 2 is suspended, 3 idle for 40 days, 4 and 5 active; 6 is an admin.
insert into auth.users (id, email, last_sign_in_at)
select pg_temp.p(n), 'creator-' || n || '@example.test',
       case n when 3 then now() - interval '40 days' when 8 then now() - interval '25 months'
              else now() end
from generate_series(1, 8) n;
insert into auth.sessions (id, user_id) values (pg_temp.p(1), pg_temp.p(1)), (pg_temp.p(4), pg_temp.p(4));
insert into profiles (id, pseudo, age_confirmed_at, created_at, is_admin)
select pg_temp.p(n), 'Createur ' || n, now(), now() - interval '30 months', n = 6
from generate_series(1, 8) n;

insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.l(9), 'creator-deleted', 'Journée jouée', current_date - 3, current_date - 3);

-- 1 season running, 2 mercato running, 3 before the mercato with nobody else, 4 only a suspended
-- and an idle participant left, 5 deleted by the admin, 6 by the purge, 7 of another creator.
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at)
select pg_temp.l(n), 'Ligue Createur ' || n,
       pg_temp.p(case n when 5 then 7 when 6 then 8 when 7 then 5 else 1 end),
       public_manager_rules(), case when n <> 3 then now() - interval '9 days' end
from generate_series(1, 7) n;
-- The lower the number, the older the participant; 5 joined league 2 before 4.
insert into manager_members (league_id, user_id, joined_at)
select pg_temp.l(v.league), pg_temp.p(u), now() - interval '20 days' + u * interval '1 hour'
from (values (1, array[1, 2, 3, 4, 5]), (2, array[1, 4, 5]), (3, array[1]), (4, array[1, 2, 3]),
             (5, array[7, 2, 3, 4, 5]), (6, array[8, 2, 3, 4, 5]), (7, array[1, 5])) v (league, users),
     unnest(v.users) u;
update manager_members set joined_at = now() - interval '30 days'
where league_id = pg_temp.l(2) and user_id = pg_temp.p(5);
insert into player_sanctions (user_id, kind, reason) values (pg_temp.p(2), 'suspension', 'Test');

-- League 1 has played its first matchday: 4 against 5.
insert into manager_matchdays (league_id, round, competition_id, bonus)
values (pg_temp.l(1), 1, pg_temp.l(9), false);
insert into manager_fixtures (league_id, round, home_id, away_id)
values (pg_temp.l(1), 1, pg_temp.p(4), pg_temp.p(5));
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus)
values (pg_temp.l(1), pg_temp.l(9), pg_temp.p(4), true, 900, 900, 0),
       (pg_temp.l(1), pg_temp.l(9), pg_temp.p(5), true, 800, 800, 0);

-- Rights: only the three functions of the app reach it.
select ok(not has_function_privilege('anon', 'private.delete_account(uuid)', 'execute'),
  'a visitor cannot delete an account by its id');
select ok(not has_function_privilege('authenticated', 'private.delete_account(uuid)', 'execute'),
  'a player cannot delete an account by its id');
select ok(not has_function_privilege('anon', 'private.hand_manager_leagues_over(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.hand_manager_leagues_over(uuid)',
                                         'execute'),
  'neither hands the leagues of someone else over');

-- By the player.
set local role authenticated;
select pg_temp.act_as(1);
select lives_ok($$select delete_my_account()$$, 'the creator deletes their account');
reset role;
select is((select count(*)::int from auth.users where id = pg_temp.p(1)), 0, 'the account is gone');
select is(pg_temp.owner_of(1), pg_temp.p(4),
  'during the season the league goes to the oldest participant neither suspended nor idle');
select is(pg_temp.members_of(1), array[pg_temp.p(2), pg_temp.p(3), pg_temp.p(4), pg_temp.p(5)],
  'every other participant is still in the league');
select results_eq(
  $$select total from manager_scores where league_id = pg_temp.l(1) order by total desc$$,
  array[900, 800], 'the others keep their points');
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.l(1)), 1,
  'the others keep their head-to-head');
select is(pg_temp.owner_of(2), pg_temp.p(5),
  'during the mercato the league goes to the one who joined first');
select is((select count(*)::int from manager_leagues where id = pg_temp.l(3)), 0,
  'a league the creator was alone in is deleted');
select is(pg_temp.owner_of(4), pg_temp.p(2),
  'with only suspended or idle participants, the league goes to the oldest');
select is(pg_temp.owner_of(7), pg_temp.p(5), 'a league of someone else keeps its creator');

-- By an admin.
set local role authenticated;
select pg_temp.act_as(6);
select lives_ok($$select admin_delete_player(pg_temp.p(7), 'Spam')$$, 'an admin deletes a creator');
reset role;
select is(pg_temp.owner_of(5), pg_temp.p(4), 'their league goes to the same heir');

-- By the purge of inactive accounts.
update profiles set inactivity_warned_at = now() - interval '22 days' where id = pg_temp.p(8);
select ok(private.purge_inactive_accounts() >= 1, 'the purge deletes an inactive creator');
select is((select count(*)::int from auth.users where id = pg_temp.p(8)), 0,
  'the inactive account is gone');
select is(pg_temp.owner_of(6), pg_temp.p(4), 'the league of the inactive creator has the same heir');

-- The heir leaves in turn.
set local role authenticated;
select pg_temp.act_as(4);
select lives_ok($$select delete_my_account()$$, 'the new creator deletes their account');
reset role;
select is(pg_temp.owner_of(1), pg_temp.p(5), 'the league goes on to the next participant');

select * from finish();
rollback;
