-- pgTAP: the season's figures of each joker (#1312), for the admin only. Leagues that have it,
-- creators told when it is turned on, times played, points it changed, times it paid.
--   Predictions: league A started, B not started (without the cocorico), C public, D closed; the
--   cards of A are on e1 (scored), e2 (locked, no points yet), e3 (open), e4 (scored, no winner's
--   mark) and e5 (a competition of an earlier season).
--   Manager: league M playing c1, league N whose mercato is not open.
-- Every other league is deleted first, so that the figures are those of this file. Rolled back.
begin;
select plan(22);

delete from leagues;
delete from manager_leagues;

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('d1312000-0000-0000-0000-0000000' || p_kind || lpad(p_n::text, 4, '0'))::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.id(text, int), pg_temp.act_as(int) to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.id('0', n), 'stats1312-' || n || '@example.test' from generate_series(1, 9) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Stats1312 ' || n, now(), n = 9 from generate_series(1, 9) n;

insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.id('c', 1), 'stats1312-now', 'Stats now', current_date, current_date),
  (pg_temp.id('c', 2), 'stats1312-old', 'Stats old', current_date - 800, current_date - 800);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id('e', n), pg_temp.id('c', case n when 5 then 2 else 1 end), 'stats1312-e' || n,
       '100 m', 'F', at, at
from (values (1, now() - interval '3 hours'), (2, now() - interval '2 hours'),
             (3, now() + interval '1 day'), (4, now() - interval '1 hour'),
             (5, now() - interval '800 days')) v(n, at);
insert into athletes (id, slug, name, country_code, gender)
values (pg_temp.id('a', 1), 'stats1312-a1', 'Stats Athlete', 'FRA', 'F');
insert into entries (event_id, athlete_id) values (pg_temp.id('e', 1), pg_temp.id('a', 1));
insert into results (event_id, athlete_id, rank, mark) values
  (pg_temp.id('e', 1), pg_temp.id('a', 1), 1, '10.50');

insert into leagues (id, name, owner_id, is_public) values
  (pg_temp.id('1', 1), 'Stats A', pg_temp.id('0', 1), false),
  (pg_temp.id('1', 2), 'Stats B', pg_temp.id('0', 1), false),
  (pg_temp.id('1', 3), 'Stats C', pg_temp.id('0', 1), true),
  (pg_temp.id('1', 4), 'Stats D', pg_temp.id('0', 1), false);
delete from league_jokers where league_id = pg_temp.id('1', 2) and kind = 'cocorico';
insert into league_members (league_id, user_id)
select pg_temp.id('1', 1), pg_temp.id('0', n) from generate_series(1, 5) n;
insert into league_competitions (league_id, competition_id, added_at) values
  (pg_temp.id('1', 1), pg_temp.id('c', 1), now() - interval '10 days');
update league_memberships set joined_at = now() - interval '900 days'
where league_id = pg_temp.id('1', 1);

insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, mark, spy_trend)
select pg_temp.id('1', 1), pg_temp.id('0', p), pg_temp.id('e', e), k,
       case when k = 'sabotage' then pg_temp.id('0', 1) end, m,
       case when k = 'spy' then '[]'::jsonb end
from (values (1, 1, 'double', null), (2, 1, 'double', null), (3, 1, 'chrono', 10.60),
             (4, 1, 'sabotage', null), (5, 1, 'mirror', null), (1, 2, 'all_or_nothing', null),
             (2, 2, 'spy', null), (3, 3, 'cocorico', null), (4, 4, 'chrono', 10.50),
             (2, 4, 'chrono', 10.50), (4, 5, 'safety_net', null)) v(p, e, k, m);
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select pg_temp.id('0', p), pg_temp.id('c', case e when 5 then 2 else 1 end), pg_temp.id('e', e),
       'prediction', pts, 'test', d::jsonb
from (values (1, 1, 10, '{"jokers": {"double": 20}, "winnerMark": 10.5}'),
             (2, 1, 0, '{"jokers": {"double": 0}, "winnerMark": 10.5}'),
             (3, 1, 3, '{"jokers": {"double": 6}, "winnerMark": 10.5}'),
             (4, 1, 5, '{"winnerMark": 10.5}'), (5, 1, 4, '{"winnerMark": 10.5}'),
             (4, 4, 5, '{}'), (2, 4, 5, '{}'),
             (4, 5, 5, '{"jokers": {"safety_net": 9}}')) v(p, e, pts, d);
insert into league_moments (league_id, key, kind, user_id, other_user_id, event_id, data) values
  (pg_temp.id('1', 1), 'sabotage:' || pg_temp.id('e', 1) || ':' || pg_temp.id('0', 4), 'sabotage',
   pg_temp.id('0', 4), pg_temp.id('0', 1), pg_temp.id('e', 1), '{"before": 20, "points": 10}'),
  (pg_temp.id('1', 1), 'mirror:' || pg_temp.id('e', 1) || ':' || pg_temp.id('0', 5), 'mirror',
   pg_temp.id('0', 5), pg_temp.id('0', 1), pg_temp.id('e', 1),
   '{"leader_points": 10, "points": 15}');
update leagues set closed_at = now() where id = pg_temp.id('1', 4);

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at) values
  (pg_temp.id('2', 1), 'Stats M', pg_temp.id('0', 1), '{}', array[pg_temp.id('c', 1)], now()),
  (pg_temp.id('2', 2), 'Stats N', pg_temp.id('0', 1), '{}', '{}', null);
insert into manager_members (league_id, user_id)
select pg_temp.id('2', 1), pg_temp.id('0', n) from generate_series(1, 3) n;
insert into manager_joker_plays (league_id, user_id, competition_id, kind)
values (pg_temp.id('2', 1), pg_temp.id('0', 1), pg_temp.id('c', 1), 'captain'),
       (pg_temp.id('2', 1), pg_temp.id('0', 2), pg_temp.id('c', 1), 'false_start'),
       (pg_temp.id('2', 1), pg_temp.id('0', 3), pg_temp.id('c', 1), 'scout');
insert into manager_express_transfers (league_id, user_id, out_amount, in_amount)
values (pg_temp.id('2', 1), pg_temp.id('0', 3), 1, 1);
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            jokers, complete, joker_effects) values
  (pg_temp.id('2', 1), pg_temp.id('c', 1), pg_temp.id('0', 1), true, 118, 100, 0, 18, true,
   '[{"kind": "captain", "by": "me", "points": 30},
     {"kind": "false_start", "by": "opponent", "points": -12}]'),
  (pg_temp.id('2', 1), pg_temp.id('c', 1), pg_temp.id('0', 2), true, 80, 80, 0, 0, true,
   '[{"kind": "false_start", "by": "me", "points": -12}]');

-- leagues, told, others | played, leagues it was played in | measured, points on average, paid
create function pg_temp.stat(p_game text, p_kind text) returns text language sql as $$
  select concat_ws(' ', leagues, told, others, '|', played, played_leagues, '|', measured,
                   coalesce(points::text, '-'), winners)
  from admin_joker_stats() where game = p_game and kind = p_kind
$$;
grant execute on function pg_temp.stat(text, text) to authenticated, anon;

set local role anon;
select throws_ok('select * from admin_joker_stats()', '42501', null,
                 'without a session, the figures are refused');
set local role authenticated;
select pg_temp.act_as(1);
select throws_ok('select * from admin_joker_stats()', '42501', null,
                 'a player, even the creator of a league, does not read the figures');

select pg_temp.act_as(9);
select is((select count(*) from admin_joker_stats()), (select count(*) from jokers),
          'one line per joker of the catalogue');
select is(pg_temp.stat('predictions', 'double'), '3 0 3 | 2 1 | 2 5.0 1',
          'Double: the points it added on average, and how often it added some');
select is(pg_temp.stat('predictions', 'cocorico'), '2 1 2 | 0 0 | 0 - 0',
          'a card on an event still open is not played yet; the league not started would be told');
select is(pg_temp.stat('predictions', 'chrono'), '3 0 3 | 1 1 | 1 15.0 1',
          'Chrono: its value within the margin; the cards given back are not played');
select is(pg_temp.stat('predictions', 'sabotage'), '3 0 3 | 1 1 | 1 -10.0 1',
          'Sabotage: what the target lost');
select is(pg_temp.stat('predictions', 'mirror'), '3 0 3 | 1 1 | 1 11.0 1',
          'Miroir: the points it gave less the player''s own');
select is(pg_temp.stat('predictions', 'all_or_nothing'), '3 0 3 | 1 1 | 0 - 0',
          'a card locked without points yet is played, not measured');
select is(pg_temp.stat('predictions', 'spy'), '3 0 3 | 1 1 | 0 - 0',
          'Espion has no effect on the points');
select is(pg_temp.stat('predictions', 'safety_net'), '3 0 3 | 0 0 | 0 - 0',
          'a card of an earlier season does not count');
select is(pg_temp.stat('manager', 'captain'), '2 0 2 | 1 1 | 1 30.0 1',
          'Capitaine: the points stored with the score');
select is(pg_temp.stat('manager', 'false_start'), '2 0 2 | 1 1 | 1 -12.0 1',
          'Faux départ: what the opponent lost, counted once');
select is(pg_temp.stat('manager', 'scout'), '2 0 2 | 1 1 | 0 - 0',
          'Scout has no effect on the points');
select is(pg_temp.stat('manager', 'express_transfer'), '2 0 2 | 1 1 | 0 - 0',
          'Transfert express, played away from a matchday, counts too');

-- The first margins of Chrono, as firstChronoMargin() in src/domain/discipline-rules.ts.
reset role;
select is((select string_agg(f || ' ' || private.chrono_margin(f), ', ' order by i)
           from unnest(array['sprint', 'hurdles', 'relay', 'middle', 'long', 'horizontal_jumps',
                             'vertical_jumps', 'throws', 'combined']) with ordinality t(f, i)),
          'sprint 0.1, hurdles 0.1, relay 0.1, middle 1, long 3, horizontal_jumps 0.05, '
          'vertical_jumps 0.05, throws 0.3, combined 50',
          'the margins of Chrono are those of the app');

-- The margin is the one of the discipline in the competition (#1320), not of the family.
insert into scale_versions (key, value, corrects)
values ('chrono_margin:100 m', 0.05, pg_temp.id('c', 1));
set local role authenticated;
select is(pg_temp.stat('predictions', 'chrono'), '3 0 3 | 1 1 | 1 0.0 0',
          'Chrono: a mark outside the margin of the competition paid nothing');
reset role;

-- Turning a joker on: only an admin, on the History, and no league changes.
update jokers set active = false where kind = 'cocorico' and game = 'predictions';
create temp table before_on as select * from league_jokers;
set local role authenticated;
select pg_temp.act_as(1);
select throws_ok($$select set_joker_active('predictions', 'cocorico', true)$$, '42501', null,
                 'a player does not turn a joker on, even by a direct call');
select pg_temp.act_as(9);
select lives_ok($$select set_joker_active('predictions', 'cocorico', true)$$,
                'an admin turns a joker on');
reset role;
select set_eq('select league_id, kind from league_jokers',
              'select league_id, kind from before_on',
              'turning a joker on changes no league');
select is((select count(*)::int from admin_actions
           where action = 'set_joker' and admin_id = pg_temp.id('0', 9)), 1,
          'turning a joker on is written in the History');
set local role authenticated;
select pg_temp.act_as(1);
select ok((select active from jokers where game = 'predictions' and kind = 'cocorico'),
          'the joker is among the cards to choose from');

select * from finish();
rollback;
