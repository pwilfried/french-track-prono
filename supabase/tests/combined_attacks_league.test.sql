-- pgTAP: issue #2372 (final check of v0.77 and v0.78): attacks of the map chained together, by direct
-- calls, in a full league of 50. Fake accounts that leave, a final cancelled then restored, a result
-- corrected, a club changed, an account excluded then deleted: each step was already played alone.
-- Then what the back-office refuses once an evening is played. The chains that work have their own
-- issue, and their cases are not here. Results: docs/securite/carte-des-attaques.md.
--   Players: 1 the creator, 2 to 4 accounts of one cheater, 5 to 50 fair players, 60 the admin.
--   Three finals, 5, 10 and 15 hours ahead.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(34);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2372000-0000-0000-000' || p_kind || '-' || lpad(p_n::text, 12, '0'))::uuid
$$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select pg_temp.id('0', n)
$$;
create function pg_temp.e(n int) returns uuid language sql immutable as $$
  select pg_temp.id('2', n)
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select pg_temp.id('4', 1)
$$;
create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- The error code of a call sent by player n, « ok » without one.
create function pg_temp.sent(n int, p_call text) returns text language plpgsql as $$
begin
  perform pg_temp.act(n);
  execute 'select ' || p_call;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function pg_temp.play(n int, p_event int, p_kind text) returns text language sql as $$
  select pg_temp.sent(n, format('play_league_joker(%L, %L, %L)', pg_temp.league(),
                                pg_temp.e(p_event), p_kind))
$$;
-- The admin saves the points of a final: « points of player n » for the players given.
create function pg_temp.score(p_event int, p_points jsonb) returns text language sql as $$
  select pg_temp.sent(60, format('set_event_scores(%L, %L)', pg_temp.e(p_event),
    (select jsonb_agg(jsonb_build_object('user_id', pg_temp.u(k::int), 'points', v::int))
     from jsonb_each_text(p_points) t(k, v))))
$$;
grant execute on function pg_temp.id(text, int), pg_temp.u(int), pg_temp.e(int), pg_temp.league(),
  pg_temp.act(int), pg_temp.sent(int, text), pg_temp.play(int, int, text), pg_temp.score(int, jsonb)
  to authenticated;
-- How many doubles each of the 50 has in play, those back in the hand left out: « cards:players ».
create function pg_temp.doubles() returns text language sql as $$
  select string_agg(cards || ':' || players, ' ' order by cards) from (
    select cards, count(*) as players from (
      select m.user_id, count(j.event_id) filter (
               where not private.joker_given_back(j.league_id, j.user_id, j.event_id, j.kind)) as cards
      from league_memberships m
      left join league_joker_plays j on j.league_id = m.league_id and j.user_id = m.user_id
                                    and j.kind = 'double'
      where m.league_id = pg_temp.league() group by m.user_id) x group by cards) y
$$;

insert into auth.users (id, email)
select pg_temp.u(n), 'combined-' || n || '@example.test' from generate_series(1, 60) n where n <= 50 or n = 60;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), 'Combine ' || n, now(), n = 60 from generate_series(1, 60) n where n <= 50 or n = 60;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', 1), 'combined', 'Combine', d, d + 1
from (select (now() at time zone 'Europe/Paris')::date as d) today;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.e(n), pg_temp.id('1', 1), 'combined-' || n, '100 m', 'F', 'final',
       now() + n * interval '5 hours', now() + n * interval '5 hours'
from generate_series(1, 3) n;
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'combined-' || n, 'Combine Athlete ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select pg_temp.e(e), pg_temp.id('3', a) from generate_series(1, 3) e, generate_series(1, 4) a;
insert into clubs (id, name, source, validated)
select pg_temp.id('5', n), 'Club Combine ' || n, 'admin', true from generate_series(1, 2) n;
update profiles set club_id = pg_temp.id('5', 1) where id in (pg_temp.u(5), pg_temp.u(6), pg_temp.u(7));
update profiles set club_id = pg_temp.id('5', 2) where id in (pg_temp.u(2), pg_temp.u(3), pg_temp.u(8));

insert into leagues (id, name, owner_id, created_at)
values (pg_temp.league(), 'Ligue Combine', pg_temp.u(1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.league(), pg_temp.u(n) from generate_series(1, 50) n;
update league_memberships set joined_at = now() - interval '2 days' where league_id = pg_temp.league();
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.league(), pg_temp.id('1', 1), now() - interval '2 days');
insert into league_jokers (league_id, kind) values (pg_temp.league(), 'double') on conflict do nothing;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.u(n), pg_temp.e(e), pg_temp.id('1', 1), pg_temp.id('3', 1), pg_temp.id('3', 2),
       pg_temp.id('3', 3)
from generate_series(1, 50) n, generate_series(1, 3) e;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.league(), user_id, event_id from predictions where competition_id = pg_temp.id('1', 1)
on conflict do nothing;

-- 1. Everybody doubles a final, it is cancelled, half of the league plays the card again, an account
--    leaves and comes back, the final is restored: one card each, never two, none lost -------------
set local role authenticated;
select is((select string_agg(distinct pg_temp.play(n, 1, 'double'), ' ') from generate_series(1, 50) n),
  'ok', 'the 50 members double the first final');
select is(pg_temp.sent(60, 'admin_cancel_event(''combined-1'', ''weather'')'), 'ok', 'it is cancelled');
reset role;
select is(pg_temp.doubles(), '0:50', 'the 50 cards are back in the hands');
set local role authenticated;
select is((select string_agg(distinct pg_temp.play(n, 2, 'double'), ' ') from generate_series(1, 25) n),
  'ok', 'half of the league plays it again on the second final');
select is(array[pg_temp.sent(2, format('leave_league(%L)', pg_temp.league())),
                pg_temp.sent(2, format('rejoin_league(%L)', pg_temp.league())),
                pg_temp.play(2, 3, 'double')],
  array['ok', 'ok', 'FT045'], 'leaving and coming back gives no second card');
select is(pg_temp.sent(60, 'admin_restore_event(''combined-1'')'), 'ok', 'the first final is restored');
reset role;
select is(pg_temp.doubles(), '1:50', 'each of the 50 has one card in play');
set local role authenticated;
select is((select string_agg(distinct pg_temp.play(n, 3, 'double'), ' ') from generate_series(1, 50) n),
  'FT045', 'and nobody plays a second one');

-- 2. The evening is played; the cheater's account moves to the rival club, the result is corrected,
--    the account is excluded, then deleted: clubs and general ranking follow each step --------------
reset role;
update events set starts_at = now() - interval '2 hours', lock_at = now() - interval '2 hours'
where id = pg_temp.e(1);
create function pg_temp.club(n int) returns text language sql security definer as $$
  select coalesce((select rank || ': ' || average || ' (' || players || ')'
                   from club_ranking(array['combined'], 2) where club_id = pg_temp.id('5', n)), 'none')
$$;
create function pg_temp.general() returns text language sql security definer as $$
  select string_agg(split_part(pseudo, ' ', 2) || ':' || points, ' ' order by points desc, pseudo)
  from ranking_page(array['combined'], null, null, 0, 50)
$$;
create function pg_temp.family() returns text language sql security definer as $$
  select string_agg(split_part(pseudo, ' ', 2) || ':' || points, ' ' order by points desc, pseudo)
  from ranking_page(array['combined'], null, 'guepard', 0, 50)
$$;
grant execute on function pg_temp.club(int), pg_temp.general(), pg_temp.family() to authenticated;
insert into player_details (profile_id, disciplines, family_ranking)
select pg_temp.u(n), '{100 m}', true from unnest(array[2, 5]) n;
set local role authenticated;
select is(pg_temp.sent(60, format('set_results(%L, %L)', pg_temp.e(1),
    (select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.id('3', r), 'rank', r, 'mark', '11.0' || r))
     from generate_series(1, 3) r))), 'ok', 'the admin enters the result');
select is(pg_temp.score(1, '{"2": 30, "3": 10, "5": 20, "6": 10, "7": 6, "8": 2}'), 'ok', 'and the points');
select is(array[pg_temp.club(1), pg_temp.club(2)], array['2: 12.0 (3)', '1: 14.0 (3)'],
  'the club of the cheater leads');
select is(pg_temp.score(1, '{"2": 4, "3": 10, "5": 20, "6": 10, "7": 6, "8": 1}'), 'ok',
  'the result is corrected');
select is(array[pg_temp.club(1), pg_temp.club(2)], array['1: 12.0 (3)', '2: 5.0 (3)'],
  'both clubs are ranked again on the corrected points');
select is(pg_temp.family(), '5:20 2:4', 'so is the ranking of a family');
select pg_temp.act(2);
update profiles set club_id = pg_temp.id('5', 1) where id = pg_temp.u(2);
select is(array[pg_temp.club(1), pg_temp.club(2)], array['1: 10.0 (4)', '2: 5.5 (2)'],
  'an account that changes club takes its points along, and is counted once');
select is(pg_temp.sent(60, format('admin_exclude_from_ranking(%L, null, %s, ''multi_account'')',
    array[pg_temp.u(2)], (select season_of(ends_on) from competitions where slug = 'combined'))), 'ok',
  'the admin excludes it');
select is(array[pg_temp.club(1), pg_temp.general(), pg_temp.family()],
  array['1: 12.0 (3)', '5:20 3:10 6:10 7:6 8:1', '5:20'], 'it leaves the three rankings');
select is(pg_temp.score(1, '{"2": 50, "3": 10, "5": 20, "6": 10, "7": 6, "8": 1}'), 'ok',
  'a second correction gives it the best score');
select is(array[pg_temp.club(1), pg_temp.general(), pg_temp.family()],
  array['1: 12.0 (3)', '5:20 3:10 6:10 7:6 8:1', '5:20'], 'the correction does not bring it back');
reset role;
select private.delete_account(pg_temp.u(2));
set local role authenticated;
select is(pg_temp.score(1, '{"2": 50, "3": 10, "5": 20, "6": 10, "7": 6, "8": 1}'), 'ok',
  'the points are computed again, the deleted account still in the list');
select is(array[pg_temp.club(1), pg_temp.general()], array['1: 12.0 (3)', '5:20 3:10 6:10 7:6 8:1'],
  'nobody else moves');

-- 3. Once the evening is played, the back-office undoes nothing in silence -------------------------
select is(pg_temp.sent(60, format('admin_set_event_odds(%L, ''[]'')', pg_temp.e(1))), 'FT005',
  'the odds of a locked final stay');
select is(array[pg_temp.sent(60, 'admin_cancel_event(''combined-1'', ''weather'')'),
                pg_temp.sent(60, 'admin_delete_event(''combined-1'')'),
                pg_temp.sent(60, 'admin_delete_competition(''combined'')')],
  array['FT061', 'FT008', 'FT008'], 'a judged final is neither cancelled nor deleted, nor its competition');
select is(pg_temp.sent(60, format('admin_update_event(''combined-1'', ''final'', %L, %L, true, ''essai'')',
    now() + interval '1 day', now() + interval '1 day')), 'FT061', 'nor opened again with its result');
select is(pg_temp.sent(60, format('admin_delete_athlete(%L)', pg_temp.id('3', 1))), '23503',
  'an athlete of the podium is not deleted');
select is(pg_temp.sent(60, format('admin_set_competition_athlete(''combined'', %L, false)',
    pg_temp.id('3', 4))), '23503', 'nor taken out of the competition while on a start list');
select is(pg_temp.sent(60, 'admin_delete_discipline(''100 m'')'), 'FT128',
  'nor is the discipline deleted');
create temp table t_scale as select * from competition_scale('combined');
select is((select array_agg(pg_temp.sent(60, x) order by n) from unnest(array[
    'admin_set_scoring_rule(''exact_slot'', 9)', 'admin_set_scoring_rule(''joker_double'', 3)',
    'admin_set_discipline_rules(''100 m'', 0.3, 0.3)', 'set_discipline_tolerance(''100 m'', 0.4)',
    'set_joker_active(''predictions'', ''double'', false)',
    format('admin_remove_athlete_discipline(%L, ''100 m'')', pg_temp.id('3', 1)),
    format('admin_set_athlete_record(%L, ''100 m'', ''pr'', ''10.50'', 10.5, null)', pg_temp.id('3', 1))
  ]) with ordinality as t(x, n)), array['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'],
  'the scale, the discipline, a joker and an athlete of the final can still be changed');
select is((select count(*)::int from (select * from t_scale
                                      except select * from competition_scale('combined')) x), 0,
  'but the evening played keeps its scale, its tolerance and its joker values');
select is(array[pg_temp.general(), (select string_agg(rank || ':' || mark, ' ' order by rank) from results
                                    where event_id = pg_temp.e(1))],
  array['5:20 3:10 6:10 7:6 8:1', '1:11.01 2:11.02 3:11.03'], 'its points and its result');
select is(pg_temp.sent(60, format('admin_merge_club(%L, %L)', pg_temp.id('5', 2), pg_temp.id('5', 1))),
  'ok', 'two clubs are merged after the evening');
select is(array[pg_temp.club(1), pg_temp.club(2)], array['1: 9.4 (5)', 'none'],
  'their players are counted once, in the club that stays');
select is(pg_temp.sent(5, format('admin_restore_event(%L)', 'combined-1')), '42501',
  'a player still restores nothing');
select is(pg_temp.general(), '5:20 3:10 6:10 7:6 8:1', 'and no point has moved');

select * from finish();
rollback;
