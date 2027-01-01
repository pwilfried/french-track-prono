-- pgTAP: issue #2364 (v0.78 attack tests, « Tricheur : pronos, jokers, points »). Replays, by direct
-- calls, what a cheater tries that no other test plays: every write at the very second of the lock,
-- an athlete of another final, a card played again after a prediction taken back or a departure, a
-- league left and entered again around the locks, then a result corrected with a card on it. What
-- is already covered elsewhere is listed in docs/securite/carte-des-attaques.md.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(35);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('23640000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('23640000-0000-0000-00aa-00000000000' || n)::uuid
$$;
create function pg_temp.e(n int) returns uuid language sql immutable as $$
  select ('23640000-0000-0000-00ee-00000000000' || n)::uuid
$$;
create function pg_temp.sign_in(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.league() returns uuid language sql stable as $$
  select current_setting('test.league')::uuid
$$;
grant execute on function pg_temp.u(int), pg_temp.a(int), pg_temp.e(int), pg_temp.sign_in(int),
  pg_temp.league() to authenticated;

-- 1 creates the league; 2 to 5 enter it; 6 is the admin.
insert into auth.users (id, email)
select pg_temp.u(n), 'cheater-' || n || '@example.test' from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), 'Tricheur ' || chr(64 + n), now(), n = 6 from generate_series(1, 6) n;
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'cheater-' || n, 'Demo Triche ' || chr(64 + n), 'FRA', 'F'
from generate_series(1, 5) n;

-- Five finals to come, one hour apart. Athlete 5 runs the fifth one only.
insert into competitions (id, slug, name, starts_on, ends_on)
values ('23640000-0000-0000-00cc-000000000001', 'cheater', 'Triche', current_date, current_date + 1);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.e(n), '23640000-0000-0000-00cc-000000000001', 'cheater-' || n, '100 m', 'F',
       now() + n * interval '1 hour', now() + n * interval '1 hour'
from generate_series(1, 5) n;
insert into entries (event_id, athlete_id)
select pg_temp.e(e), pg_temp.a(a) from generate_series(1, 5) e, generate_series(1, 5) a
where a < 5 or e = 5;

set local role authenticated;
select pg_temp.sign_in(1);
select set_config('test.league', league_id::text, true), set_config('test.code', invite_code, true)
from create_league('Ligue Triche', array['cheater'], false, '{}',
                   array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider']);
do $$ begin
  for n in 2..5 loop
    perform pg_temp.sign_in(n);
    perform join_league(current_setting('test.code'));
  end loop;
end $$;
-- Everybody has the same podium on the first four finals, added to the league.
do $$ begin
  for n in 1..5 loop
    perform pg_temp.sign_in(n);
    insert into predictions (user_id, event_id, p1, p2, p3)
    select pg_temp.u(n), pg_temp.e(e), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3)
    from generate_series(1, 4) e
    where (n, e) <> (5, 1);
    perform set_prediction_leagues(pg_temp.e(e), array[pg_temp.league()])
    from generate_series(1, 4) e where (n, e) <> (5, 1);
  end loop;
end $$;

-- Impossible podiums ----------------------------------------------------------------------------
select pg_temp.sign_in(1);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.u(1), pg_temp.e(5), pg_temp.a(1), pg_temp.a(1), pg_temp.a(1))$$, '23514', null,
  'the same athlete three times is refused');
select throws_ok($$update predictions set p3 = pg_temp.a(5) where event_id = pg_temp.e(4)$$, '23503',
  null, 'an athlete entered in another final only is refused');
select throws_ok($$insert into predictions (user_id, event_id)
  values (pg_temp.u(1), pg_temp.e(5))$$, 'FT006', null, 'an empty podium is refused');

-- The same card twice ---------------------------------------------------------------------------
select pg_temp.sign_in(2);
select lives_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(3), 'spy')$$,
  'a player reads the trend with the spy');
select lives_ok($$delete from predictions where event_id = pg_temp.e(3) and user_id = pg_temp.u(2)$$,
  'they take their podium back');
select throws_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(4), 'spy')$$, 'FT045', null,
  'the spy stays spent');
select lives_ok($$select leave_league(pg_temp.league()), rejoin_league(pg_temp.league())$$,
  'they leave the league and come back');
select throws_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(4), 'spy')$$, 'FT045', null,
  'the spy is still spent');

select pg_temp.sign_in(3);
select lives_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(1), 'double')$$,
  'a player doubles a final');
select lives_ok($$select leave_league(pg_temp.league()), rejoin_league(pg_temp.league())$$,
  'they leave the league and come back before the lock');
select throws_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(4), 'double')$$, 'FT045', null,
  'the double is not played a second time');
select is((select count(*) from league_joker_plays where user_id = pg_temp.u(3)), 1::bigint,
  'it is down once');

-- At the very second of the lock ----------------------------------------------------------------
reset role;
update events set lock_at = now() where id = pg_temp.e(1);
set local role authenticated;
select pg_temp.sign_in(5);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.u(5), pg_temp.e(1), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3))$$, 'P0001', null,
  'no new podium at the second of the lock');
select pg_temp.sign_in(3);
select throws_ok($$update predictions set p1 = pg_temp.a(4) where event_id = pg_temp.e(1)
  and user_id = pg_temp.u(3)$$, 'P0001', null, 'no change');
delete from predictions where event_id = pg_temp.e(1) and user_id = pg_temp.u(3);
select is((select count(*) from predictions where event_id = pg_temp.e(1)
           and user_id = pg_temp.u(3)), 1::bigint, 'a podium is not taken back');
select throws_ok($$select set_prediction_leagues(pg_temp.e(1), '{}')$$, 'FT043', null,
  'nor taken out of a league');
select throws_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(1), 'outsider')$$, 'FT043',
  null, 'no card goes down');
select throws_ok($$select remove_league_joker(pg_temp.league(), pg_temp.e(1))$$, 'FT043', null,
  'and none is taken back');

-- In and out of the league at the right moment ---------------------------------------------------
-- Player 4 is in the league for final 1 and away for final 2. Player 5 is removed before both.
select pg_temp.sign_in(1);
select lives_ok($$select remove_league_member(pg_temp.league(), pg_temp.u(5))$$,
  'the creator removes a player');
reset role;
update events set lock_at = now() - interval '2 hours', starts_at = now() - interval '2 hours'
where id = pg_temp.e(1);
update events set lock_at = now() - interval '1 hour', starts_at = now() - interval '1 hour'
where id = pg_temp.e(2);
update league_memberships set joined_at = now() - interval '1 day' where league_id = pg_temp.league();
-- The moves above all happened « now »: the same ones, spread over the evening.
delete from league_member_absences where league_id = pg_temp.league();
update league_memberships set left_at = now() - interval '3 hours'
where league_id = pg_temp.league() and user_id = pg_temp.u(5);
update league_memberships set left_at = now() - interval '90 minutes'
where league_id = pg_temp.league() and user_id = pg_temp.u(4);
set local role authenticated;
select pg_temp.sign_in(4);
select lives_ok($$select rejoin_league(pg_temp.league())$$,
  'the player away for one final comes back after its lock');

-- The removed player keeps playing by direct calls.
select pg_temp.sign_in(5);
select throws_ok($$select play_league_joker(pg_temp.league(), pg_temp.e(4), 'double')$$, '42501', null,
  'a removed player plays no card');
select throws_ok($$select rejoin_league(pg_temp.league())$$, 'P0002', null,
  'nor comes back without the code');

-- The points, with a card, a correction and a disqualification ------------------------------------
-- What the app stores: the points of the podium, and what the double would make of them.
create function pg_temp.score(p_event int, p_points int) returns void language sql as $$
  select set_event_scores(pg_temp.e(p_event), (
    select jsonb_agg(jsonb_build_object('user_id', user_id, 'points', p_points,
      'detail', jsonb_build_object('jokers', jsonb_build_object('double', 2 * p_points))))
    from predictions where event_id = pg_temp.e(p_event)))
$$;
create function pg_temp.season_points(n int) returns bigint language sql stable as $$
  select points from league_season_ranking(pg_temp.league(), season_of(current_date + 1))
  where user_id = pg_temp.u(n)
$$;
grant execute on function pg_temp.score(int, int), pg_temp.season_points(int) to authenticated;

select pg_temp.sign_in(6);
select lives_ok($$select pg_temp.score(1, 12), pg_temp.score(2, 12)$$, 'two finals are scored');
select is(pg_temp.season_points(1), 24::bigint, 'a player there all evening has both');
select is(pg_temp.season_points(3), 36::bigint, 'the double counts once');
select is(pg_temp.season_points(4), 12::bigint,
  'who was away at a lock has the other final only, before and after coming back');
select is(pg_temp.season_points(5), 0::bigint, 'who was removed before has nothing');

select lives_ok($$select pg_temp.score(1, 5)$$, 'the first final is corrected after a disqualification');
select is(pg_temp.season_points(1), 17::bigint, 'the corrected points replace the first ones');
select is(pg_temp.season_points(3), 22::bigint, 'the double follows: 2 × 5, then 12');
create temp table before as
select user_id, points from league_season_ranking(pg_temp.league(), season_of(current_date + 1));
select lives_ok($$select pg_temp.score(2, 12), pg_temp.score(1, 5)$$,
  'everything is computed again, in another order');
select results_eq(
  $$select user_id, points from league_season_ranking(pg_temp.league(), season_of(current_date + 1))
    order by user_id$$, $$select user_id, points from before order by user_id$$,
  'no total moves');
select is((select count(*) from score_events where event_id = pg_temp.e(1)
           and user_id = pg_temp.u(3)), 1::bigint, 'a final gives a player one line of points, never two');

-- Nobody writes their own points.
select pg_temp.sign_in(3);
select throws_ok($$select pg_temp.score(1, 999)$$, '42501', null, 'a player computes no points');
select throws_ok($$insert into score_events (user_id, competition_id, event_id, source, points, reason)
  values (pg_temp.u(3), '23640000-0000-0000-00cc-000000000001', pg_temp.e(3), 'manual', 999, 'x')$$,
  '42501', null, 'nor writes a line of points, even under another source');

select * from finish();
rollback;
