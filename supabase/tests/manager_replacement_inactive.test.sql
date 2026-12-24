-- pgTAP: the creator of a Manager league replaces an inactive player only, after a notice of
-- 48 hours (#2263, break check v0.63). Inactive: no lineup validated by the player on the last 2
-- matchdays played (a lineup carried over by the app does not count) nor for a matchday not
-- locked yet; before 2 matchdays, no lineup validated and no bid, even lost (#2277). The admin keeps the right without condition. The attacks: invite
-- for an active player, take the team before the 48 hours or after a refusal, refuse in the
-- player's place, read the notices of another.
--   Players: 1 creator, 2 active, 3 inactive, 4 and 6 invitees, 5 admin, 7 outsider.
--   League f1: matchdays on c1 and c2 (both started), c3 (later). League f2: no matchday played.
--   League f3: no matchday played, player 3 lost every bid of the closed round.
-- Rolled back at the end.
begin;
select plan(45);

insert into auth.users (id, email)
select ('c2263c22-0000-0000-0000-00000000000' || n)::uuid, 'ia' || n || '@example.test'
from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('c2263c22-0000-0000-0000-00000000000' || n)::uuid, 'Absent ' || n, now()
from generate_series(1, 7) n;
update profiles set is_admin = true where id = 'c2263c22-0000-0000-0000-000000000005';

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('c2263c22-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league(p_n int) returns uuid language sql immutable as $$
  select ('c2263c22-0000-0000-0000-0000000000f' || p_n)::uuid
$$;
create function pg_temp.competition(p_n int) returns uuid language sql immutable as $$
  select ('c2263c22-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('c2263c22-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2263c22-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
-- The pending invitation of player n's place, and the latest invitation of that place.
create function pg_temp.pending(p_n int) returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where leaving_id = ('c2263c22-0000-0000-0000-00000000000' || p_n)::uuid and status = 'pending'
$$;
create function pg_temp.last(p_n int) returns manager_replacements
language sql stable security definer as $$
  select * from manager_replacements
  where leaving_id = ('c2263c22-0000-0000-0000-00000000000' || p_n)::uuid
  order by created_at desc, id limit 1
$$;
grant execute on function pg_temp.player(int), pg_temp.league(int), pg_temp.competition(int),
  pg_temp.as_player(int), pg_temp.pending(int), pg_temp.last(int) to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.competition(1), 'absent-c1', 'Meeting Absent 1', current_date - 10, current_date - 10),
  (pg_temp.competition(2), 'absent-c2', 'Meeting Absent 2', current_date - 3, current_date - 3),
  (pg_temp.competition(3), 'absent-c3', 'Meeting Absent 3', current_date + 20, current_date + 20);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'absent-athlete-' || n, 'Athlète Absent ' || n, 'FRA', 'F'
from generate_series(1, 2) n;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values
  (pg_temp.league(1), 'Ligue des Absents', pg_temp.player(1), '{}',
   array[pg_temp.competition(1), pg_temp.competition(2), pg_temp.competition(3)],
   now() - interval '20 days'),
  (pg_temp.league(2), 'Ligue Neuve', pg_temp.player(1), '{}', array[pg_temp.competition(3)],
   now() - interval '1 day'),
  (pg_temp.league(3), 'Ligue des Enchères', pg_temp.player(1), '{}', array[pg_temp.competition(3)],
   now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(1), pg_temp.player(1)),
  (pg_temp.league(1), pg_temp.player(2)),
  (pg_temp.league(1), pg_temp.player(3)),
  (pg_temp.league(2), pg_temp.player(1)),
  (pg_temp.league(2), pg_temp.player(2)),
  (pg_temp.league(2), pg_temp.player(3)),
  (pg_temp.league(3), pg_temp.player(1)),
  (pg_temp.league(3), pg_temp.player(3));
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(1), 1, pg_temp.competition(1), false),
  (pg_temp.league(1), 2, pg_temp.competition(2), false),
  (pg_temp.league(1), 3, pg_temp.competition(3), false),
  (pg_temp.league(2), 1, pg_temp.competition(3), false);
-- Player 3 bid in league 1 (an athlete won), long ago: it no longer counts after 2 matchdays.
insert into manager_rounds (league_id, round, ends_at) values
  (pg_temp.league(1), 1, now() - interval '15 days'),
  (pg_temp.league(2), 1, now()),
  (pg_temp.league(3), 1, now() - interval '1 hour');
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  (pg_temp.league(1), pg_temp.athlete(1), pg_temp.player(3), 10, 1),
  (pg_temp.league(2), pg_temp.athlete(1), pg_temp.player(2), 10, 1),
  (pg_temp.league(2), pg_temp.athlete(2), pg_temp.player(3), 0, 1),
  (pg_temp.league(3), pg_temp.athlete(1), pg_temp.player(1), 20, 1);
-- In league 3, the creator outbid player 3: the lost bid left manager_bids at the round's end.
insert into manager_round_bids (league_id, round, user_id, athlete_id, amount, bid_at, won) values
  (pg_temp.league(3), 1, pg_temp.player(3), pg_temp.athlete(1), 10, now() - interval '2 hours',
   false),
  (pg_temp.league(3), 1, pg_temp.player(1), pg_temp.athlete(1), 20, now() - interval '2 hours',
   true);
-- Player 2 validated the lineup of c2; player 3's lineups of c1 and c2 were carried over.
alter table manager_lineups disable trigger trg_manager_lineup_lock;
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids, carried_from) values
  (pg_temp.league(1), pg_temp.competition(2), pg_temp.player(2), array[pg_temp.athlete(2)], null),
  (pg_temp.league(1), pg_temp.competition(1), pg_temp.player(3), array[pg_temp.athlete(1)],
   pg_temp.competition(1)),
  (pg_temp.league(1), pg_temp.competition(2), pg_temp.player(3), array[pg_temp.athlete(1)],
   pg_temp.competition(1));
alter table manager_lineups enable trigger trg_manager_lineup_lock;

-- Rights.
select ok(not has_function_privilege('anon', 'my_manager_replacement_notices()', 'execute'),
  'a visitor cannot read notices');
select ok(not has_function_privilege('anon', 'manager_replaceable(uuid)', 'execute'),
  'a visitor cannot read who may be replaced');
select ok(not has_function_privilege('authenticated', 'private.manager_inactive(uuid, uuid)',
  'execute'), 'a player cannot call the inactivity check directly');

-- Who is inactive.
select ok(not private.manager_inactive(pg_temp.league(1), pg_temp.player(2)),
  'a lineup validated by the player on the last 2 matchdays makes them active');
select ok(private.manager_inactive(pg_temp.league(1), pg_temp.player(3)),
  'lineups carried over by the app do not make the player active');
select ok(private.manager_inactive(pg_temp.league(1), pg_temp.player(1)),
  'a player without any lineup on the last 2 matchdays is inactive');
select ok(not private.manager_inactive(pg_temp.league(2), pg_temp.player(2)),
  'before 2 matchdays, a bid makes the player active');
select ok(private.manager_inactive(pg_temp.league(2), pg_temp.player(3)),
  'before 2 matchdays, an athlete given at no cost is not a bid');
select ok(private.manager_inactive(pg_temp.league(2), pg_temp.player(1)),
  'before 2 matchdays, a player without lineup nor bid is inactive');
select ok(not private.manager_inactive(pg_temp.league(3), pg_temp.player(3)),
  'before 2 matchdays, a bid lost at a closed round makes the player active');

set local role authenticated;

-- The creator cannot hand over the team of an active player.
select pg_temp.as_player(1);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(2), 'Absent 4'), 'FT085', null,
  'the creator cannot invite a replacement for an active player');
select throws_ok(format('select * from manager_replacement_place(%L, %L)', pg_temp.league(1),
  pg_temp.player(2)), '42501', null, 'the creator cannot open the place of an active player');
select is((select array_agg(user_id order by user_id) from manager_replaceable(pg_temp.league(1))),
  array[pg_temp.player(1), pg_temp.player(3)],
  'the creator may replace themselves and the inactive player only');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(3),
  pg_temp.player(3), 'Absent 4'), 'FT085', null,
  'the creator cannot outbid a player to replace them');
select pg_temp.as_player(2);
select is((select array_agg(user_id) from manager_replaceable(pg_temp.league(1))),
  array[pg_temp.player(2)], 'a participant may replace only themselves');
select pg_temp.as_player(7);
select is((select count(*)::int from manager_replaceable(pg_temp.league(1))), 0,
  'an outsider may replace nobody');

-- The admin keeps the right, without notice.
select pg_temp.as_player(5);
select is((select count(*)::int from manager_replaceable(pg_temp.league(1))), 3,
  'the admin may replace every participant');
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(2), 'Absent 4'), 'the admin invites a replacement for an active player');
select ok((pg_temp.last(2)).notice_until is null, 'an invitation of the admin has no notice');
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(2)),
  'the admin withdraws it');

-- The creator invites for the inactive player 3: 48 hours of notice.
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(3), 'Absent 4'), 'the creator invites a replacement for an inactive player');
select ok((pg_temp.last(3)).notice_until between now() + interval '47 hours'
                                             and now() + interval '49 hours',
  'the player has 48 hours to refuse');
select ok((pg_temp.last(3)).expires_at > (pg_temp.last(3)).notice_until,
  'the invitation lasts beyond the notice, for the invitee to take over');

-- The player is told; nobody else reads it.
select pg_temp.as_player(3);
select is((select row(league_name, invitee_pseudo)::text from my_manager_replacement_notices()),
  row('Ligue des Absents', 'Absent 4')::text, 'the player replaced reads the notice');
select pg_temp.as_player(7);
select is((select count(*)::int from my_manager_replacement_notices()), 0,
  'a player does not read the notices of another');

-- The invitee sees when they may take over, and cannot before.
select pg_temp.as_player(4);
select ok((select takes_over_at from my_manager_replacement_invitations()) > now(),
  'the invitee reads when they may take the team');
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending(3)),
  'FT086', null, 'the invitee cannot take the team before the 48 hours');

-- Only the player replaced refuses.
select pg_temp.as_player(2);
select throws_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(3)),
  '42501', null, 'another participant cannot refuse in the player''s place');
select pg_temp.as_player(4);
select throws_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(3)),
  '42501', null, 'the invitee cannot withdraw the invitation of the creator');
select pg_temp.as_player(3);
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(3)),
  'the player replaced refuses');
select is((pg_temp.last(3)).status, 'refused', 'the refusal is kept as such');
reset role;
update manager_replacements set notice_until = now() - interval '1 minute'
where id = (pg_temp.last(3)).id;
set local role authenticated;
select pg_temp.as_player(4);
select throws_ok(format('select answer_manager_replacement(%L, true)', (pg_temp.last(3)).id),
  'FT084', null, 'a refused invitation cannot be taken, even after the 48 hours');

-- Validating a lineup refuses too. The refusal above protects player 3 until the next matchday
-- locks (#2286): it is moved before c2, which locked since.
reset role;
update manager_replacements set answered_at = now() - interval '5 days'
where id = (pg_temp.last(3)).id;
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(3), 'Absent 4'), 'the creator invites again');
reset role;
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
values (pg_temp.league(1), pg_temp.competition(3), pg_temp.player(3), array[pg_temp.athlete(1)]);
select is((pg_temp.last(3)).status, 'refused', 'a lineup validated by the player refuses');

-- The lineup validated for c3, not locked yet, keeps the player active: no new invitation (#2277).
select ok(not private.manager_inactive(pg_temp.league(1), pg_temp.player(3)),
  'a lineup validated for the next matchday makes the player active');
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(3), 'Absent 6'), 'FT085', null,
  'the creator cannot invite again once the player validated the next lineup');
select is((select array_agg(user_id) from manager_replaceable(pg_temp.league(1))),
  array[pg_temp.player(1)], 'the player who validated the next lineup is not listed');
reset role;
-- Back to an absent player 3 for the next case.
alter table manager_lineups disable trigger trg_manager_lineup_lock;
delete from manager_lineups where league_id = pg_temp.league(1)
  and competition_id = pg_temp.competition(3) and user_id = pg_temp.player(3);
alter table manager_lineups enable trigger trg_manager_lineup_lock;
update manager_replacements set answered_at = now() - interval '5 days'
where leaving_id = pg_temp.player(3) and status = 'refused';

-- After 48 hours without refusal, the invitee takes the team.
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(3), 'Absent 6'), 'the creator invites player 6');
select pg_temp.as_player(6);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending(3)),
  'FT086', null, 'player 6 cannot take the team yet, even calling the function directly');
reset role;
update manager_replacements set notice_until = now() - interval '1 minute'
where id = pg_temp.pending(3);
set local role authenticated;
select pg_temp.as_player(6);
select is(answer_manager_replacement(pg_temp.pending(3), true), pg_temp.league(1),
  'after 48 hours without refusal, player 6 takes the team');
reset role;
select ok(exists (select 1 from manager_members where league_id = pg_temp.league(1)
                  and user_id = pg_temp.player(6)), 'player 6 has the place');
select ok(not exists (select 1 from manager_members where league_id = pg_temp.league(1)
                      and user_id = pg_temp.player(3)), 'player 3 left the league');

-- A player who asks to go is replaced as soon as the invitee accepts.
set local role authenticated;
select pg_temp.as_player(2);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(1),
  pg_temp.player(2), 'Absent 4'), 'player 2 asks to be replaced');
select ok((pg_temp.last(2)).notice_until is null, 'a player who asks to go gives no notice');
select pg_temp.as_player(4);
select is(answer_manager_replacement(pg_temp.pending(2), true), pg_temp.league(1),
  'the invitee takes the team of the player who asked at once');

select * from finish();
rollback;
