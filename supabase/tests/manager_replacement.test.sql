-- pgTAP: replacing a participant of a Manager league once its mercato is open (#1984). The
-- player who goes, the creator or the admin looks a player up by pseudo and invites them; only the
-- invitee accepts, once, within 48 hours; the whole team passes (athletes, lineups even locked,
-- scores, jokers, head-to-heads, the place), and the creator's seat with it. The attacks: invite
-- without the right, accept for another, accept twice, a blocked or member invitee, read the
-- athletes before accepting, list every pseudo.
--   Players: 1 creator, 2 who goes, 3 participant, 4 the invitee, 5 blocked, 6 outsider, 7 admin.
--   Matchdays: 1 on c1 (started, scored: player 2 beat player 1), 2 on c2 (later).
-- Rolled back at the end.
begin;
select plan(53);

insert into auth.users (id, email)
select ('a1984a19-0000-0000-0000-00000000000' || n)::uuid, 'r' || n || '@example.test'
from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a1984a19-0000-0000-0000-00000000000' || n)::uuid, 'Relayeur ' || n, now()
from generate_series(1, 7) n;
update profiles set blocked_at = now() where id = 'a1984a19-0000-0000-0000-000000000005';
update profiles set is_admin = true where id = 'a1984a19-0000-0000-0000-000000000007';

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('a1984a19-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'a1984a19-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.competition(p_n int) returns uuid language sql immutable as $$
  select ('a1984a19-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('a1984a19-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'a1984a19-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
grant execute on function pg_temp.player(int), pg_temp.league(), pg_temp.competition(int),
  pg_temp.athlete(int), pg_temp.as_player(int) to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.competition(1), 'relay-c1', 'Relais Meeting 1', current_date - 1, current_date - 1),
  (pg_temp.competition(2), 'relay-c2', 'Relais Meeting 2', current_date + 20, current_date + 20);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'relay-athlete-' || n, 'Athlète Relais ' || n, 'FRA', 'F'
from generate_series(1, 3) n;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Ligue du Relais', pg_temp.player(1), '{}',
        array[pg_temp.competition(1), pg_temp.competition(2)], null);
insert into manager_members (league_id, user_id, joined_at) values
  (pg_temp.league(), pg_temp.player(1), now() - interval '3 days'),
  (pg_temp.league(), pg_temp.player(2), now() - interval '2 days'),
  (pg_temp.league(), pg_temp.player(3), now() - interval '1 day');
insert into manager_rounds (league_id, round, ends_at) values (pg_temp.league(), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  (pg_temp.league(), pg_temp.athlete(1), pg_temp.player(2), 10, 1),
  (pg_temp.league(), pg_temp.athlete(2), pg_temp.player(2), 12, 1),
  (pg_temp.league(), pg_temp.athlete(3), pg_temp.player(1), 15, 1);
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(), 1, pg_temp.competition(1), false),
  (pg_temp.league(), 2, pg_temp.competition(2), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.league(), 1, pg_temp.player(2), pg_temp.player(1)),
  (pg_temp.league(), 2, pg_temp.player(3), pg_temp.player(2));
-- Player 2's lineup of c1, locked since it started.
alter table manager_lineups disable trigger trg_manager_lineup_lock;
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
values (pg_temp.league(), pg_temp.competition(1), pg_temp.player(2), array[pg_temp.athlete(1)]);
alter table manager_lineups enable trigger trg_manager_lineup_lock;
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions) values
  (pg_temp.league(), pg_temp.competition(1), pg_temp.player(2), true, 30, 30, 0, 0),
  (pg_temp.league(), pg_temp.competition(1), pg_temp.player(1), true, 20, 20, 0, 0);
insert into manager_joker_plays (league_id, user_id, competition_id, kind)
values (pg_temp.league(), pg_temp.player(2), pg_temp.competition(2), 'coaching');

-- Rights.
select ok(not has_function_privilege('anon', 'search_manager_replacement(uuid, uuid, text)',
  'execute'), 'a visitor cannot search a replacement');
select ok(not has_function_privilege('anon', 'invite_manager_replacement(uuid, uuid, text)',
  'execute'), 'a visitor cannot invite a replacement');
select ok(not has_function_privilege('anon', 'answer_manager_replacement(uuid, boolean)',
  'execute'), 'a visitor cannot answer an invitation');
select ok(not has_function_privilege('anon', 'cancel_manager_replacement(uuid)', 'execute'),
  'a visitor cannot withdraw an invitation');
select ok(not has_function_privilege('anon', 'manager_replacement_place(uuid, uuid)', 'execute'),
  'a visitor cannot read a place');
select ok(not has_function_privilege('anon', 'my_manager_replacement_invitations()', 'execute'),
  'a visitor cannot read invitations');
select ok(not has_function_privilege('public', 'manager_takeovers(uuid)', 'execute'),
  'public cannot read the takeovers');
select ok(has_function_privilege('authenticated', 'answer_manager_replacement(uuid, boolean)',
  'execute'), 'a signed-in player can answer an invitation');
select ok(not has_table_privilege('authenticated', 'manager_replacements', 'select'),
  'a player does not read the invitations table directly');

set local role authenticated;

-- Before the mercato, one leaves instead (#1983).
select pg_temp.as_player(2);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 4'), 'FT079', null, 'nobody is replaced before the mercato');
reset role;
update manager_leagues set mercato_opened_at = now() - interval '5 days' where id = pg_temp.league();
set local role authenticated;

-- Nobody acts for a place that is not theirs.
select pg_temp.as_player(3);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 4'), '42501', null,
  'a participant cannot hand over the team of another');
select throws_ok(format('select * from search_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Rel'), '42501', null, 'a participant cannot search for another');
select pg_temp.as_player(6);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 6'), '42501', null, 'an outsider cannot give themselves a team');
select throws_ok(format('select * from manager_replacement_place(%L, %L)', pg_temp.league(),
  pg_temp.player(2)), '42501', null, 'an outsider cannot read a place');
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 4'), '42501', null, 'nobody invites without being signed in');

-- The search: a prefix of 3 characters, 5 players at most, no blocked account, not oneself.
select pg_temp.as_player(2);
select is((select count(*)::int from search_manager_replacement(pg_temp.league(),
  pg_temp.player(2), 'Re')), 0, 'two characters find nobody');
select is((select array_agg(pseudo order by pseudo) from search_manager_replacement(
  pg_temp.league(), pg_temp.player(2), 'relayeur')),
  array['Relayeur 1', 'Relayeur 3', 'Relayeur 4', 'Relayeur 6', 'Relayeur 7'],
  'the search finds 5 players at most, without the blocked one nor the player who goes');
select is((select array_agg(pseudo order by pseudo) from search_manager_replacement(
  pg_temp.league(), pg_temp.player(2), 'relayeur') where member),
  array['Relayeur 1', 'Relayeur 3'], 'the participants show as such');
select is((select count(*)::int from search_manager_replacement(pg_temp.league(),
  pg_temp.player(2), '%%%')), 0, 'a wildcard does not list every player');
select is((select count(*)::int from search_manager_replacement(pg_temp.league(),
  pg_temp.player(2), 'ayeur')), 0, 'the search matches the start of the pseudo only');

-- The invitee is a real, free, unblocked player.
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 5'), 'FT081', null, 'a blocked account cannot be invited');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Personne'), 'FT081', null, 'an unknown pseudo cannot be invited');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 3'), 'FT080', null, 'a participant cannot be invited');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 2'), 'FT080', null, 'one cannot invite oneself');

-- Player 2 invites player 4, once.
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'relayeur 4'), 'the player who goes invites a player by pseudo');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 6'), 'FT082', null, 'one invitation at a time');
select is((select invitee_pseudo from manager_replacement_place(pg_temp.league(),
  pg_temp.player(2))), 'Relayeur 4', 'the player who goes sees the pending invitation');
reset role;
create temp table t_invitation as
select id from manager_replacements where league_id = pg_temp.league() and status = 'pending';
grant select on t_invitation to authenticated;
create function pg_temp.invitation() returns uuid language sql as $$
  select id from t_invitation $$;
grant execute on function pg_temp.invitation() to authenticated;
set local role authenticated;

-- The invitee reads the numbers, never the athletes nor the lineup.
select pg_temp.as_player(4);
select is((select row(rank, members, points, athletes, rounds_left, rounds_total)::text
           from my_manager_replacement_invitations()),
  row(1, 3, 3, 2, 1, 2)::text,
  'the invitee reads the place, the points, the size of the team and the matchdays left');
select is((select count(*)::int from manager_awards where league_id = pg_temp.league()), 0,
  'the invitee does not read the athletes of the team');
select is((select count(*)::int from manager_lineups where league_id = pg_temp.league()), 0,
  'the invitee does not read the lineups of the team');
select is((select count(*)::int from manager_leagues where id = pg_temp.league()), 0,
  'the invitee does not read the league yet');

-- Only the invitee answers.
select pg_temp.as_player(6);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.invitation()),
  '42501', null, 'nobody accepts an invitation sent to another');
select pg_temp.as_player(3);
select throws_ok(format('select cancel_manager_replacement(%L)', pg_temp.invitation()),
  '42501', null, 'a participant cannot withdraw the invitation of another');

-- The creator withdraws it: it can no longer be accepted.
select pg_temp.as_player(1);
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.invitation()),
  'the creator withdraws a pending invitation');
select pg_temp.as_player(4);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.invitation()),
  'FT084', null, 'a withdrawn invitation cannot be accepted');

-- The admin invites for player 2 (the creator may not: player 2 is active, #2263); player 4
-- accepts.
select pg_temp.as_player(7);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(2), 'Relayeur 4'), 'the admin invites a replacement for player 2');
reset role;
delete from t_invitation;
insert into t_invitation
select id from manager_replacements where league_id = pg_temp.league() and status = 'pending';
set local role authenticated;
select pg_temp.as_player(4);
select is(answer_manager_replacement(pg_temp.invitation(), true), pg_temp.league(),
  'the invitee accepts the team');
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.invitation()),
  'FT084', null, 'an invitation is accepted once');
select is((select count(*)::int from manager_awards where league_id = pg_temp.league()
           and user_id = pg_temp.player(4)), 2, 'the new participant has the athletes of the team');
select is((select count(*)::int from manager_lineups where league_id = pg_temp.league()), 1,
  'the new participant has the lineup of the team, even locked');
reset role;
select is((select array_agg(user_id order by user_id) from manager_members
           where league_id = pg_temp.league()),
  array[pg_temp.player(1), pg_temp.player(3), pg_temp.player(4)],
  'the new participant takes the place of the player gone');
select is((select joined_at from manager_members where league_id = pg_temp.league()
           and user_id = pg_temp.player(4))::date, (now() - interval '2 days')::date,
  'the place keeps its rank of arrival');
select is((select total from manager_scores where league_id = pg_temp.league()
           and user_id = pg_temp.player(4)), 30, 'the points stay with the team');
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.league()
           and pg_temp.player(4) in (home_id, away_id)), 2, 'the head-to-heads follow the team');
select is((select count(*)::int from manager_joker_plays where league_id = pg_temp.league()
           and user_id = pg_temp.player(4)), 1, 'the jokers follow the team');
select is((select status from manager_replacements where id = pg_temp.invitation()), 'accepted',
  'the invitation stays as the trace of the replacement');
set local role authenticated;
select pg_temp.as_player(2);
select is((select count(*)::int from manager_leagues where id = pg_temp.league()), 0,
  'the player gone no longer reads the league');
select pg_temp.as_player(3);
select is((select from_pseudo from manager_takeovers(pg_temp.league())
           where user_id = pg_temp.player(4)), 'Relayeur 2',
  'the participants read who took over which team');

-- The creator gets replaced: the new player becomes the creator.
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(1), 'Relayeur 6'), 'the creator invites their own replacement');
select pg_temp.as_player(6);
select lives_ok(format('select answer_manager_replacement(id, true) from '
  || 'my_manager_replacement_invitations()'), 'the invitee accepts the creator''s team');
reset role;
select is((select owner_id from manager_leagues where id = pg_temp.league()), pg_temp.player(6),
  'the replacement of the creator becomes the creator');

-- The admin may invite for any participant; a player cannot search without end.
set local role authenticated;
select pg_temp.as_player(7);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Relayeur 1'), 'the admin invites a replacement');
reset role;
insert into manager_replacement_searches (user_id)
select pg_temp.player(6) from generate_series(1, 30);
set local role authenticated;
select pg_temp.as_player(6);
select throws_ok(format('select * from search_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(6), 'Rel'), 'FT078', null, 'a player cannot search without end');

select * from finish();
rollback;
