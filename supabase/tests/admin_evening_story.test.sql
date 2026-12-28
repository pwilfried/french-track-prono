-- pgTAP: the figures of an evening for the stories (#2619). admin_evening_story() answers an admin
-- only (second factor included), gives counts and never a player, says nothing of a final whose
-- predictions are open, and leaves out blocked and invented accounts (@example.test). The players who
-- must count therefore carry a reserved .example address, invented too. Rolled back at the end.
begin;
select plan(30);

select ok(not has_function_privilege('anon', 'admin_evening_story(text, date)', 'execute'),
  'a visitor cannot call admin_evening_story');

-- 1 the admin, 2 to 5 players who count, 6 a blocked player, 7 a demo account.
insert into auth.users (id, email)
select ('b2619000-0000-0000-0000-00000000000' || n)::uuid,
       case when n = 7 then ' Story-7@Example.test' else 'story-' || n || '@players.example' end
from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, blocked_at)
select ('b2619000-0000-0000-0000-00000000000' || n)::uuid, 'Pseudo Secret ' || n, now(), n = 1,
       case when n = 6 then now() end
from generate_series(1, 7) n;

insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('b2619000-0000-0000-0000-0000000000c1', 'story-test', 'Meeting inventé', '2031-01-08', '2031-01-09', false),
  ('b2619000-0000-0000-0000-0000000000c2', 'story-draft', 'Brouillon', '2031-01-08', '2031-01-08', true);
insert into athletes (id, slug, name, country_code, gender)
select ('b2619000-0000-0000-0000-0000000000a' || n)::uuid, 'story-' || n, 'Inventée ' || n, 'FRA', 'F'
from generate_series(1, 5) n;
-- e1 final with a result, e2 final still open, e3 cancelled final, e4 a heat, e5 after midnight (same
-- evening), e6 the next evening, e7 in a draft, e8 a final with odds and « autre athlète ».
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('b2619000-0000-0000-0000-0000000000e1', 'b2619000-0000-0000-0000-0000000000c1', 'story-e1', '100 m', 'F', 'final', '2031-01-08 19:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e2', 'b2619000-0000-0000-0000-0000000000c1', 'story-e2', '200 m', 'F', 'final', '2031-01-08 20:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e3', 'b2619000-0000-0000-0000-0000000000c1', 'story-e3', '400 m', 'F', 'final', '2031-01-08 21:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e4', 'b2619000-0000-0000-0000-0000000000c1', 'story-e4', '800 m', 'F', 'series', '2031-01-08 18:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e5', 'b2619000-0000-0000-0000-0000000000c1', 'story-e5', '800 m', 'F', 'final', '2031-01-09 02:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e6', 'b2619000-0000-0000-0000-0000000000c1', 'story-e6', '1500 m', 'F', 'final', '2031-01-09 19:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e7', 'b2619000-0000-0000-0000-0000000000c2', 'story-e7', '100 m', 'F', 'final', '2031-01-08 19:00+01', now() + interval '1 hour'),
  ('b2619000-0000-0000-0000-0000000000e8', 'b2619000-0000-0000-0000-0000000000c1', 'story-e8', '5000 m', 'F', 'final', '2031-01-09 03:00+01', now() + interval '1 hour');
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.id::text like 'b2619000-%' and a.id::text like 'b2619000-%';

-- On e1: 2 and 3 find the podium 1-2-3, 4 says 2-1-3, 5 says 1-4-5; 6 (blocked) and 7 (demo) too.
alter table predictions disable trigger trg_prediction_lock;
create function pg_temp.predict(p_player int, p_event int, p1 int, p2 int, p3 int) returns void
language sql as $$
  insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
  select ('b2619000-0000-0000-0000-00000000000' || p_player)::uuid, e.id, e.competition_id,
         ('b2619000-0000-0000-0000-0000000000a' || p1)::uuid,
         ('b2619000-0000-0000-0000-0000000000a' || p2)::uuid,
         ('b2619000-0000-0000-0000-0000000000a' || p3)::uuid
  from events e where e.id = ('b2619000-0000-0000-0000-0000000000e' || p_event)::uuid
$$;
select pg_temp.predict(2, 1, 1, 2, 3);
select pg_temp.predict(3, 1, 1, 2, 3);
select pg_temp.predict(4, 1, 2, 1, 3);
select pg_temp.predict(5, 1, 1, 4, 5);
select pg_temp.predict(6, 1, 1, 2, 3);
select pg_temp.predict(7, 1, 1, 2, 3);
select pg_temp.predict(p, e, 1, 2, 3) from generate_series(2, 3) p, generate_series(2, 3) e;
-- On e8, only 1 and 2 have odds: player 2 puts « autre athlète » third, and 3 wins the bronze.
insert into event_odds (event_id, athlete_id, odds) values
  ('b2619000-0000-0000-0000-0000000000e8', 'b2619000-0000-0000-0000-0000000000a1', 2),
  ('b2619000-0000-0000-0000-0000000000e8', 'b2619000-0000-0000-0000-0000000000a2', 3),
  ('b2619000-0000-0000-0000-0000000000e8', null, 5);
select pg_temp.predict(2, 8, 1, 2, null);
select pg_temp.predict(3, 8, 2, 1, null);
insert into frenchtrack_picks (event_id, p1, p2, p3, points, scored_at)
select id, 'b2619000-0000-0000-0000-0000000000a2', 'b2619000-0000-0000-0000-0000000000a1',
       'b2619000-0000-0000-0000-0000000000a3', case when slug = 'story-e1' then 5 end,
       case when slug = 'story-e1' then now() end
from events where slug in ('story-e1', 'story-e2');

select set_config('request.jwt.claims',
  '{"sub":"b2619000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
create function pg_temp.final(p_event int) returns jsonb language sql as $$
  select f from jsonb_array_elements(admin_evening_story('story-test', '2031-01-08') -> 'finals') f
  where f ->> 'event_id' = 'b2619000-0000-0000-0000-0000000000e' || p_event
$$;
create function pg_temp.athlete(p_event int, p_athlete int) returns jsonb language sql as $$
  select a - 'athlete_id'::text - 'name'::text - 'country_code'::text
  from jsonb_array_elements(pg_temp.final(p_event) -> 'counts' -> 'athletes') a
  where a ->> 'athlete_id' = 'b2619000-0000-0000-0000-0000000000a' || p_athlete
$$;

-- Everything is still open.
select is(pg_temp.final(1) -> 'counts', 'null'::jsonb,
  'an open final gives no figure, not even to an admin');
select is(pg_temp.final(1) -> 'locked', 'false'::jsonb, 'an open final says it is not locked');
select is(admin_evening_story('story-test', '2031-01-08') -> 'players', '0'::jsonb,
  'the predictions of open finals do not count in the evening');
select ok(admin_evening_story('story-test', '2031-01-08')::text not like '%Inventée%',
  'the FrenchTrack podium of an open final stays hidden');

update events set lock_at = now() - interval '1 minute'
where slug in ('story-e1', 'story-e3', 'story-e4', 'story-e5', 'story-e6', 'story-e7', 'story-e8');

select is(pg_temp.final(1) -> 'counts' -> 'predictions', '4'::jsonb,
  'the blocked player and the demo account do not count');
select is(pg_temp.athlete(1, 1), '{"first": 3, "second": 1, "third": 0, "rank": null, "without_odds": true}'::jsonb,
  'an athlete comes with the number of players at each place');
select is(pg_temp.final(1) -> 'counts' -> 'perfect', '0'::jsonb,
  'nobody has a perfect podium before the result');

insert into results (event_id, athlete_id, rank)
select 'b2619000-0000-0000-0000-0000000000e1', ('b2619000-0000-0000-0000-0000000000a' || n)::uuid, n
from generate_series(1, 4) n;
insert into results (event_id, athlete_id, rank)
select 'b2619000-0000-0000-0000-0000000000e8', ('b2619000-0000-0000-0000-0000000000a' || n)::uuid, n
from generate_series(1, 3) n;
-- FrenchTrack has 5 points: 2 beats it, 3 ties, 4 loses; the blocked and demo players beat it.
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select ('b2619000-0000-0000-0000-00000000000' || v.n)::uuid, 'b2619000-0000-0000-0000-0000000000c1',
       'b2619000-0000-0000-0000-0000000000e1', 'prediction', v.points, 'prediction'
from (values (2, 12), (3, 5), (4, 3), (6, 12), (7, 12)) as v(n, points);
update events set status = 'finished', cancelled_at = now(), cancel_reason = 'weather'
where slug = 'story-e3';

select is(pg_temp.final(1) -> 'finished', 'true'::jsonb, 'a final with its result is finished');
select is(pg_temp.athlete(1, 2) -> 'rank', '2'::jsonb, 'an athlete of the podium has its rank');
select is(pg_temp.athlete(1, 4) -> 'rank', 'null'::jsonb, 'a rank off the podium is not given');
select is(pg_temp.final(1) -> 'counts' -> 'perfect', '2'::jsonb, 'two players found the podium');
select is(pg_temp.final(1) -> 'counts' -> 'exact_places', '8'::jsonb,
  'the exact places add up: 3 + 3 + 1 + 1');
select is((pg_temp.final(1) -> 'counts' -> 'challenge') - 'podium'::text,
  '{"points": 5, "players": 3, "beaten_by": 1}'::jsonb,
  'the challenge counts the scored players, and those strictly above FrenchTrack');
select is(pg_temp.final(8) -> 'counts' -> 'perfect', '1'::jsonb,
  '« autre athlète » finds the place of an athlete without odds, as in the scoring');

-- « autre athlète » is counted apart, by place, and never on an athlete (#2896).
select is(pg_temp.final(8) -> 'counts' -> 'others', '{"first": 0, "second": 0, "third": 2}'::jsonb,
  'the players with « autre athlète » are counted at each place');
select is(pg_temp.athlete(8, 3),
  '{"first": 0, "second": 0, "third": 0, "rank": 3, "without_odds": true}'::jsonb,
  'an athlete without odds says so, its own counts unchanged');
select is(pg_temp.athlete(8, 1) -> 'without_odds', 'false'::jsonb, 'an athlete with odds says so');
select is(pg_temp.final(1) -> 'counts' -> 'others', '{"first": 0, "second": 0, "third": 0}'::jsonb,
  'nobody has « autre athlète » on a final without odds');
-- A winner without odds: 3 wins, and one of the two players put « autre athlète » first.
update predictions set p1 = null, p3 = 'b2619000-0000-0000-0000-0000000000a1'
where event_id = 'b2619000-0000-0000-0000-0000000000e8'
  and user_id = 'b2619000-0000-0000-0000-000000000002';
update results set rank = case athlete_id when 'b2619000-0000-0000-0000-0000000000a3' then 1
                                          when 'b2619000-0000-0000-0000-0000000000a1' then 3
                                          else 2 end
where event_id = 'b2619000-0000-0000-0000-0000000000e8';
select is(pg_temp.final(8) -> 'counts' -> 'others' -> 'first', '1'::jsonb,
  'the player who put « autre athlète » first is counted on a win without odds');
select is(pg_temp.final(8) -> 'counts' -> 'perfect', '1'::jsonb,
  'and has the perfect podium, as before');

-- A tie for the bronze: either athlete is an exact hit.
update results set rank = 3
where event_id = 'b2619000-0000-0000-0000-0000000000e1'
  and athlete_id = 'b2619000-0000-0000-0000-0000000000a4';
select is(pg_temp.athlete(1, 4) -> 'rank', '3'::jsonb, 'a tied athlete has the shared rank');

select is(pg_temp.final(3) -> 'counts', 'null'::jsonb, 'a cancelled final gives no figure');
select is(admin_evening_story('story-test', '2031-01-08') -> 'players', '4'::jsonb,
  'a player of several finals counts once in the evening');
select is(
  (select array_agg(f ->> 'slug' order by n)
   from jsonb_array_elements(admin_evening_story('story-test', '2031-01-08') -> 'finals')
        with ordinality as x(f, n)),
  array['story-e1', 'story-e2', 'story-e3', 'story-e5', 'story-e8'],
  'the evening holds its finals in order, the night included, no heat and no other day');
select is(admin_evening_story('story-draft', '2031-01-08'), null, 'a draft competition says nothing');
select is(admin_evening_story('story-test', '2031-03-01'), null, 'a day without a final says nothing');
select ok(admin_evening_story('story-test', '2031-01-08')::text !~
    '(Pseudo Secret|players\.example|b2619000-0000-0000-0000-00000000000[1-7])',
  'no pseudo, no e-mail and no player id in the figures');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b2619000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_evening_story('story-test', '2031-01-08')$$, '42501', null,
  'a player who is not an admin is refused');
select set_config('request.jwt.claims',
  '{"sub":"b2619000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_evening_story('story-test', '2031-01-08')$$, '42501', null,
  'an admin without the second factor is refused');

select * from finish();
rollback;
