-- pgTAP (#1964): break check of v0.60 (rankings by season). A player goes around the season picker
-- and calls the two functions the season rankings read directly: my_season (rank and points of a
-- season, security definer) and evening_ranking (« Ce soir » added up in the database). Invented
-- or empty seasons, a flood of made-up competitions, dates out of range, a draft competition, a
-- podium not yet locked, a score line written by hand, and the points past 1 000 score lines per
-- competition. Every attack here is refused. Rolled back at the end.
--
-- Not here, filed instead: my_season lists the finals of a draft competition (#2145).
begin;
select plan(16);

-- A published competition: 12 finals on the evening of 23 Nov 2026 (Paris time), 100 fictional
-- players with a line on each: 1 200 score lines. Points spread over 0..7, no tie breaker.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('b6060000-0000-0000-0000-0000000000c1', 'bc60-published', 'Casse 60', '2026-11-23', '2026-11-23');
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('b6060000-0000-0000-0000-0000000000c2', 'bc60-draft', 'Casse 60 brouillon', '2027-03-01',
   '2027-03-01', true);
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select 'b6060000-0000-0000-0000-0000000000c1', 'bc60-final-' || e, '100 m', 'F', 'final', t,
       t - interval '1 hour'
from (select e, (timestamp '2026-11-23 19:00' + e * interval '5 minutes') at time zone 'Europe/Paris' as t
      from generate_series(1, 12) e) x;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('b6060000-0000-0000-0000-0000000000e1', 'b6060000-0000-0000-0000-0000000000c2', 'bc60-draft-final',
   '200 m', 'F', 'final', '2027-03-01 19:00+01', '2027-03-01 18:00+01'),
  ('b6060000-0000-0000-0000-0000000000e2', 'b6060000-0000-0000-0000-0000000000c1', 'bc60-open-final',
   '400 m', 'F', 'final', now() + interval '2 days', now() + interval '1 day');

insert into auth.users (id, email)
select ('b6060000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'bc60-' || i || '@example.test'
from generate_series(1, 100) i;
insert into profiles (id, pseudo, age_confirmed_at)
select ('b6060000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'Casse60' || lpad(i::text, 3, '0'),
       now()
from generate_series(1, 100) i;

insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select p.id, e.competition_id, e.id, 'prediction', hashtext(p.pseudo || e.slug) & 7, 'prediction',
       '{}'::jsonb
from profiles p
join events e on e.competition_id = 'b6060000-0000-0000-0000-0000000000c1' and e.round = 'final'
               and e.slug like 'bc60-final-%'
where p.pseudo like 'Casse60%';
-- The admin already scored the draft final (results entered before publishing).
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail) values
  ('b6060000-0000-0000-0000-000000000002', 'b6060000-0000-0000-0000-0000000000c2',
   'b6060000-0000-0000-0000-0000000000e1', 'prediction', 12, 'prediction', '{}'::jsonb);

-- Player 2 predicts the final still open: nobody else may learn it.
insert into athletes (id, slug, name, country_code, gender) values
  ('b6060000-0000-0000-0000-0000000000a1', 'bc60-a1', 'Athlète Casse Un', 'FRA', 'F'),
  ('b6060000-0000-0000-0000-0000000000a2', 'bc60-a2', 'Athlète Casse Deux', 'GBR', 'F'),
  ('b6060000-0000-0000-0000-0000000000a3', 'bc60-a3', 'Athlète Casse Trois', 'USA', 'F');
insert into entries (event_id, athlete_id)
select 'b6060000-0000-0000-0000-0000000000e2', a.id from athletes a where a.slug like 'bc60-a%';
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('b6060000-0000-0000-0000-000000000002', 'b6060000-0000-0000-0000-0000000000e2',
   'b6060000-0000-0000-0000-0000000000c1', 'b6060000-0000-0000-0000-0000000000a1',
   'b6060000-0000-0000-0000-0000000000a2', 'b6060000-0000-0000-0000-0000000000a3');
alter table predictions enable trigger trg_prediction_lock;

-- What player 1 must read, straight from the lines.
create temporary table expected on commit drop as
with totals as (
  select user_id, sum(points)::int as points
  from score_events where competition_id = 'b6060000-0000-0000-0000-0000000000c1'
  group by user_id
)
select t.points,
       1 + (select count(*) from totals o where o.points > t.points)::int as rank
from totals t where t.user_id = 'b6060000-0000-0000-0000-000000000001';
grant select on expected to authenticated;

-- 1. A visitor calls nothing.
select ok(not has_function_privilege('anon', 'public.my_season(text[])', 'execute')
          and not has_function_privilege('anon', 'public.evening_ranking(text[], date, boolean)',
                                         'execute'),
  'a visitor cannot read a season nor « Ce soir »');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b6060000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- 2. Points past 1 000 score lines per competition.
select is((select (my_season(array['bc60-published']) ->> 'players')::int), 100,
  'every player of a competition with 1 200 score lines is counted in the season');
select is((select (my_season(array['bc60-published']) ->> 'points')::int),
          (select points from expected), 'the player gets all their points past 1 000 lines');
select is((select (my_season(array['bc60-published']) ->> 'rank')::int),
          (select rank from expected), 'and the right rank');
select is((select count(*)::int from evening_ranking(array['bc60-published'], '2026-11-24')), 100,
  '« Ce soir » gives every player of the evening past 1 000 lines');

-- 3. A season made up, empty, or a flood of competitions.
select is(my_season(array['bc60-invented']) - 'computedEvents' - 'finals' - 'lines'
            - 'predictedEventIds' - 'frenchWinnerEventIds',
          '{"rank": null, "players": 0, "points": 0}'::jsonb,
  'an invented competition gives an empty season, not someone else''s');
select is((select (my_season(null) ->> 'players')::int), 0, 'no competition gives an empty season');
select is((select (my_season(array(select 'bc60-x' || i from generate_series(1, 10000) i))
                   ->> 'players')::int), 0,
  'ten thousand made-up competitions give an empty season');
select is_empty($$select * from evening_ranking(array['bc60-invented'], '2026-11-24')$$,
  '« Ce soir » of an invented competition is empty');

-- 4. Dates out of range for « Ce soir ».
select is_empty($$select * from evening_ranking(array['bc60-published'], '0001-01-01')$$,
  'a day before every final shows no line');
select is((select array_agg(distinct day) from evening_ranking(array['bc60-published'], '9999-12-31')),
          array['2026-11-23'::date], 'a day far ahead shows the last evening with points only');
select is_empty($$select * from evening_ranking(array['bc60-published'], '2026-11-23', true)
                  where day <> '2026-11-23'$$,
  'claiming finals today never shows another day');

-- 5. A draft competition stays hidden from « Ce soir ».
select is_empty($$select * from evening_ranking(array['bc60-draft'], '2027-03-02')$$,
  '« Ce soir » shows no line of a draft competition');

-- 6. A podium not yet locked, through the season of another competition.
select is((select position('b6060000-0000-0000-0000-0000000000e2'
                           in my_season(array['bc60-published']) ->> 'predictedEventIds')), 0,
  'a player never learns which open final another player predicted');
select is((select position('b6060000-0000-0000-0000-0000000000a1'
                           in my_season(array['bc60-published', 'bc60-draft'])::text)), 0,
  'nor the athletes of their podium');

-- 7. A score line written by hand to climb a season.
select throws_ok($$insert into score_events (user_id, competition_id, event_id, source, points, reason)
                   values (auth.uid(), 'b6060000-0000-0000-0000-0000000000c1', null, 'manual', 999,
                           'manual')$$,
  '42501', null, 'a player cannot write a score line to climb a season');
reset role;

select * from finish();
rollback;
