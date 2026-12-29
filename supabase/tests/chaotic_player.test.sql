-- pgTAP: people leave while the game runs (rehearsal #2368, docs/repetition/2368.md): what the
-- database pushes back and no other test replays. The attacks that went through have their own
-- issue; nothing here expects a value their fix would change. Rolled back at the end.
begin;
select plan(20);

-- Players 1 to 6, 9 the admin. Competition 1 holds event 1 (locked, scored) and events 2 and 3 (tomorrow).
create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2368000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2', 'session_id', pg_temp.id('5', p_n))::text, true)
$$;
create function pg_temp.league_points(p_season int) returns bigint language sql security definer as $$
  select sum(points)::bigint from private.league_season_points(pg_temp.id('4', 1), p_season)
$$;
grant execute on function pg_temp.id(text, int), pg_temp.act_as(int), pg_temp.league_points(int)
  to authenticated;

insert into auth.users (id, email)
select pg_temp.id('0', n), 'chaos2368-' || n || '@example.test' from unnest(array[1, 2, 3, 4, 5, 6, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Chaos2368 ' || n, now(), n = 9 from unnest(array[1, 2, 3, 4, 5, 6, 9]) n;
-- A live session, asked by delete_my_account() (#2381).
insert into auth.sessions (id, user_id, created_at, updated_at)
select pg_temp.id('5', n), pg_temp.id('0', n), now(), now() from unnest(array[1, 2, 3, 4, 5, 6, 9]) n;

insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.id('1', 1), 'chaos2368', 'Chaos 2368', '2031-06-10', '2031-06-12');
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 1), 'chaos2368-e' || n, '100 m', 'F', 'final', at, at
from (values (1, now()), (2, now() + interval '1 day'), (3, now() + interval '1 day')) as t(n, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'chaos2368-' || n, 'Chaos Athlete ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 3) e, generate_series(1, 4) a;

insert into leagues (id, name, owner_id)
values (pg_temp.id('4', 1), 'Chaos 2368', pg_temp.id('0', 1));
insert into league_memberships (league_id, user_id, role, joined_at)
select pg_temp.id('4', 1), pg_temp.id('0', n), (case n when 1 then 'owner' else 'member' end)::league_role,
       now() - interval '2 days'
from generate_series(1, 3) n;
insert into league_competitions (league_id, competition_id)
values (pg_temp.id('4', 1), pg_temp.id('1', 1));
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 1),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from generate_series(1, 3) u, generate_series(1, 3) e;
alter table predictions enable trigger trg_prediction_lock;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), pg_temp.id('0', u), pg_temp.id('2', e)
from generate_series(1, 3) u, generate_series(1, 3) e
on conflict do nothing;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select pg_temp.id('0', u), pg_temp.id('1', 1), pg_temp.id('2', 1), 'prediction', 10 * u, 'prediction'
from generate_series(1, 3) u;

-- 1. The season turns while the league plays.
select is(pg_temp.league_points(2031), 60::bigint, 'before: the league counts 60 points');
select pg_temp.act_as(9);
set local role authenticated;
select lives_ok($$select admin_update_competition('chaos2368', 'Chaos 2368', 'international', null, null,
  '2031-11-10', '2031-11-12')$$, 'the admin puts a competition under way off to the next season');
reset role;
select is(array[pg_temp.league_points(2031), pg_temp.league_points(2032)], array[0, 60]::bigint[],
  'its points follow it to the next season: none lost, none counted twice');
select pg_temp.act_as(9);
set local role authenticated;
select lives_ok($$select admin_set_season_cutover(12, 31)$$,
  'the admin moves the start of the season with the league open');
reset role;
select is(array[pg_temp.league_points(2031), pg_temp.league_points(2032)], array[60, 0]::bigint[],
  'the points follow the new start');
select pg_temp.act_as(9);
set local role authenticated;
select lives_ok($$select admin_set_season_cutover(10, 1)$$, 'and moves it back');
reset role;
select is(array[pg_temp.league_points(2031), pg_temp.league_points(2032)], array[0, 60]::bigint[],
  'the league has the same points as before');

-- 2. The target of a Sabotage deletes their account before the lock.
select pg_temp.act_as(2);
set local role authenticated;
select lives_ok($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 2), 'sabotage',
  pg_temp.id('0', 3))$$, 'player 2 plays a Sabotage on player 3');
select pg_temp.act_as(3);
select lives_ok($$select delete_my_account()$$, 'the target deletes their account');
select pg_temp.act_as(2);
select lives_ok($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 3), 'sabotage',
  pg_temp.id('0', 1))$$, 'the card is back in the hand: it is played on another member');
reset role;
select is(pg_temp.league_points(2032), 30::bigint, 'those who stay keep their points');

-- 3. Everyone leaves, the creator last.
select pg_temp.act_as(2);
set local role authenticated;
select leave_league(pg_temp.id('4', 1));
select pg_temp.act_as(1);
select lives_ok($$select leave_league(pg_temp.id('4', 1))$$, 'the creator left alone leaves');
reset role;
select is(
  (select count(*) from leagues where id = pg_temp.id('4', 1))
  + (select count(*) from league_memberships where league_id = pg_temp.id('4', 1))
  + (select count(*) from league_predictions where league_id = pg_temp.id('4', 1))
  + (select count(*) from league_joker_plays where league_id = pg_temp.id('4', 1)), 0::bigint,
  'the empty league is gone, and leaves nothing behind');
select is((select count(*) from predictions where competition_id = pg_temp.id('1', 1)), 6::bigint,
  'the podiums of those who stay in the game are untouched');

-- 4. A Manager league: a bidder is suspended, the season starts with them.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, player_target,
                             mercato_opened_at, season_legs)
select pg_temp.id('4', 2), 'Chaos Manager', pg_temp.id('0', 1), rules,
       array[pg_temp.id('1', 1)], 4, now() - interval '3 days', 1 from manager_rules;
insert into manager_members (league_id, user_id)
select pg_temp.id('4', 2), pg_temp.id('0', n) from unnest(array[1, 2, 4, 5]) n;
insert into manager_bids (league_id, user_id, athlete_id, amount)
values (pg_temp.id('4', 2), pg_temp.id('0', 4), pg_temp.id('3', 1), 7);
select pg_temp.act_as(9);
set local role authenticated;
select lives_ok($$select admin_suspend_player(pg_temp.id('0', 4), '7_days', 'Triche')$$,
  'a player is suspended with a bid under way');
reset role;
select private.award_manager_round(pg_temp.id('4', 2), 1, now());
select results_eq($$select user_id, amount from manager_awards where league_id = pg_temp.id('4', 2)$$,
  $$select pg_temp.id('0', 4), 7$$, 'the bid placed before the suspension still wins the athlete');
update manager_leagues set mercato_closed_at = now() where id = pg_temp.id('4', 2);
select is((select count(*) from manager_fixtures where league_id = pg_temp.id('4', 2)
           and pg_temp.id('0', 4) in (home_id, away_id)), 3::bigint,
  'the season is drawn with the suspended player: nobody is left without an opponent');

-- 5. The player to replace deletes their account before the invitee answers.
insert into manager_replacements (id, league_id, leaving_id, invitee_id, invited_by)
values (pg_temp.id('6', 1), pg_temp.id('4', 2), pg_temp.id('0', 5), pg_temp.id('0', 6), pg_temp.id('0', 1));
select pg_temp.act_as(5);
set local role authenticated;
select lives_ok($$select delete_my_account()$$, 'the player to replace deletes their account');
select pg_temp.act_as(6);
select throws_ok($$select answer_manager_replacement(pg_temp.id('6', 1), true)$$, 'FT084', null,
  'the invitee is told the invitation has no object any more');
reset role;
select is((select count(*) from manager_members where league_id = pg_temp.id('4', 2)
           and user_id = pg_temp.id('0', 6)), 0::bigint, 'and does not enter without a team');

select * from finish();
rollback;
