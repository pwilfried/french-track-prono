-- pgTAP: v0.63 break check (#2070). Replays, at the lowest level, the attacks on the replacement
-- of a Manager player (#1984) and the deletion of a league (#1985) that their own tests leave
-- out: write the invitations table directly, accept an invitation once declined, expired, or
-- after one's account was blocked, act on a place after being replaced, act as the creator after
-- handing the seat over, read the head-to-heads or the takeovers of a league one is not in,
-- read another player's invitations, take a team over once the season is over, and delete a
-- league as the admin through the creator's function.
--   Players: 1 creator, 2 and 3 participants, 4 and 8 invitees, 5 outsider, 6 admin,
--   7 invitee blocked after the invitation. The mercato is open. Rolled back at the end.
begin;
select plan(28);

insert into auth.users (id, email)
select ('b2070b20-0000-0000-0000-00000000000' || n)::uuid, 'bc' || n || '@example.test'
from generate_series(1, 8) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('b2070b20-0000-0000-0000-00000000000' || n)::uuid, 'Casseur ' || n, now()
from generate_series(1, 8) n;
update profiles set is_admin = true where id = 'b2070b20-0000-0000-0000-000000000006';

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('b2070b20-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'b2070b20-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.competition() returns uuid language sql immutable as $$
  select 'b2070b20-0000-0000-0000-0000000000c1'::uuid
$$;
-- A second matchday, not scored yet: the season is not over.
create function pg_temp.competition2() returns uuid language sql immutable as $$
  select 'b2070b20-0000-0000-0000-0000000000c2'::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'b2070b20-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
-- The pending invitation of the league (one at a time in this file).
create function pg_temp.pending() returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where league_id = 'b2070b20-0000-0000-0000-0000000000f1' and status = 'pending'
$$;
-- The latest invitation sent to player n.
create function pg_temp.last(p_n int) returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where invitee_id = ('b2070b20-0000-0000-0000-00000000000' || p_n)::uuid
  order by created_at desc limit 1
$$;
grant execute on function pg_temp.player(int), pg_temp.league(), pg_temp.competition(),
  pg_temp.as_player(int), pg_temp.pending(), pg_temp.last(int) to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.competition(), 'break-v063-c1', 'Meeting du Casseur', current_date + 20,
   current_date + 20),
  (pg_temp.competition2(), 'break-v063-c2', 'Finale du Casseur', current_date + 40,
   current_date + 40);
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Ligue du Casseur', pg_temp.player(1), '{}',
        array[pg_temp.competition(), pg_temp.competition2()], now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(), pg_temp.player(1)),
  (pg_temp.league(), pg_temp.player(2)),
  (pg_temp.league(), pg_temp.player(3));
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(), 1, pg_temp.competition(), false),
  (pg_temp.league(), 2, pg_temp.competition2(), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.league(), 1, pg_temp.player(2), pg_temp.player(1));
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions) values
  (pg_temp.league(), pg_temp.competition(), pg_temp.player(2), true, 30, 30, 0, 0);

set local role authenticated;

-- 1. Nobody writes the invitations table directly: only the functions do.
select pg_temp.as_player(4);
select throws_ok(format($$ insert into manager_replacements (league_id, leaving_id, invitee_id,
  invited_by, status) values (%L, %L, %L, %L, 'accepted') $$, pg_temp.league(),
  pg_temp.player(2), pg_temp.player(4), pg_temp.player(4)), '42501', null,
  'a player cannot write themselves an accepted invitation');
select throws_ok($$ update manager_replacements set invitee_id = auth.uid() $$, '42501', null,
  'a player cannot redirect an invitation to themselves');

-- 2. An outsider reads neither the head-to-heads (first leg, home duel) nor the scores.
select pg_temp.as_player(5);
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.league()), 0,
  'an outsider does not read the head-to-heads of a league');
select is((select count(*)::int from manager_scores where league_id = pg_temp.league()), 0,
  'an outsider does not read the scores (average, form) of a league');

-- 3. A declined invitation cannot be accepted afterwards.
select pg_temp.as_player(2);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Casseur 4'), 'player 2 invites player 4');
select pg_temp.as_player(4);
select lives_ok(format('select answer_manager_replacement(%L, false)', pg_temp.pending()),
  'player 4 declines');
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.last(4)),
  'FT084', null,
  'a declined invitation cannot be accepted afterwards');

-- 4. An invitee blocked after the invitation cannot accept it.
select pg_temp.as_player(2);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Casseur 7'), 'player 2 invites player 7');
reset role;
update profiles set blocked_at = now() where id = pg_temp.player(7);
set local role authenticated;
select pg_temp.as_player(7);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending()),
  'FT014', null, 'an invitee blocked since the invitation cannot take the team');
select is((select count(*)::int from manager_members where league_id = pg_temp.league()
  and user_id = pg_temp.player(7)), 0, 'the blocked invitee did not join');
select pg_temp.as_player(2);
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending()),
  'player 2 withdraws the invitation of the blocked player');

-- 5. An invitation past its 48 hours cannot be accepted, and no longer shows.
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Casseur 4'), 'player 2 invites player 4 again');
reset role;
update manager_replacements set expires_at = now() - interval '1 minute'
where id = pg_temp.pending();
set local role authenticated;
select pg_temp.as_player(4);
select is((select count(*)::int from my_manager_replacement_invitations()), 0,
  'an expired invitation no longer shows to the invitee');
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending()),
  'FT084', null, 'an expired invitation cannot be accepted');

-- 6. Player 8 is invited: nobody else reads or answers the invitation.
select pg_temp.as_player(2);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Casseur 8'), 'player 2 invites player 8 (the old one expires)');
select pg_temp.as_player(5);
select is((select count(*)::int from my_manager_replacement_invitations()), 0,
  'a player does not read the invitations of another');
select pg_temp.as_player(8);
select is(answer_manager_replacement(pg_temp.pending(), true), pg_temp.league(),
  'player 8 takes the team of player 2');

-- 7. The player replaced no longer acts on the place, nor reads the league.
select pg_temp.as_player(2);
select throws_ok(format('select * from search_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Cas'), '42501', null, 'the player replaced no longer searches for the place');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(8), 'Casseur 5'), '42501', null,
  'the player replaced cannot hand their former team on');
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.league()), 0,
  'the player replaced no longer reads the head-to-heads');

-- 8. The creator hands the seat over: the old creator loses every right of the creator.
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(1), 'Casseur 4'), 'the creator invites player 4 for their own place');
select pg_temp.as_player(4);
select lives_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending()),
  'player 4 takes the creator''s team');
select pg_temp.as_player(1);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 5'), '42501', null,
  'the old creator no longer replaces a participant');

-- 9. The takeovers are read by the members only.
select pg_temp.as_player(5);
select is((select count(*)::int from manager_takeovers(pg_temp.league())), 0,
  'an outsider does not read who took over whom');
select pg_temp.as_player(3);
select is((select count(*)::int from manager_takeovers(pg_temp.league())), 2,
  'a member reads both takeovers');

-- 10. The admin does not delete a league through the creator's function.
select pg_temp.as_player(6);
select throws_ok(format('select delete_manager_league(%L)', pg_temp.league()), '42501', null,
  'the admin does not delete a league through the creator''s function');

-- 11. Once the season is over, no team changes hands, even with an invitation sent before.
select pg_temp.as_player(3);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 5'), 'player 3 invites player 5');
reset role;
insert into manager_honours (league_id, standings, duels, players)
values (pg_temp.league(), '[]', '[]', '[]');
set local role authenticated;
select pg_temp.as_player(5);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending()),
  'FT083', null, 'an invitation sent before the end of the season cannot be accepted after it');

select * from finish();
rollback;
