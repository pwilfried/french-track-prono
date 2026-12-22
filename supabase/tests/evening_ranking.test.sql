-- pgTAP: « Ce soir » for all players added up in the database (#1953). More than 1 000 score lines
-- in one competition (PostgREST's max_rows) give every player of the evening the right total, rank
-- and move; one line per player; the night up to 6 am belongs to the evening before; a blocked
-- player stays out. Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(13);

-- A competition of its own: 6 finals on the evening of 23 Nov 2026, 4 on the 24th plus one at
-- 2:30 am on the 25th (Paris time, still the evening of the 24th). 100 fictional players with a
-- line on each final: 1 100 lines.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('e7e10000-0000-0000-0000-0000000000c1', 'evening-test', 'Test soir', '2026-11-23',
   '2026-11-25');
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select 'e7e10000-0000-0000-0000-0000000000c1', 'evening-' || e, '100 m', 'F', t, t - interval '1 hour'
from (select e, case when e <= 6 then timestamp '2026-11-23 19:00' + e * interval '5 minutes'
                     when e <= 10 then timestamp '2026-11-24 19:00' + e * interval '5 minutes'
                     else timestamp '2026-11-25 02:30' end at time zone 'Europe/Paris' as t
      from generate_series(1, 11) e) x;
insert into auth.users (id, email)
select ('e7e10000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'ev' || i || '@example.test'
from generate_series(1, 100) i;
insert into profiles (id, pseudo, age_confirmed_at)
select ('e7e10000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'Ev' || lpad(i::text, 3, '0'),
       now()
from generate_series(1, 100) i;
-- Points spread over 0..7 per final; a perfect podium for Ev003 on the first final of the 24th.
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select p.id, e.competition_id, e.id, 'prediction', hashtext(p.pseudo || e.slug) & 7, 'prediction',
       case when p.pseudo = 'Ev003' and e.slug = 'evening-7'
            then '{"reasons": [{"kind": "perfect_podium"}]}'::jsonb else '{}'::jsonb end
from profiles p
join events e on e.competition_id = 'e7e10000-0000-0000-0000-0000000000c1'
where p.pseudo like 'Ev%';

-- What « Ce soir » must say, straight from the lines: the evening of the 24th (finals 7 to 11),
-- ranked on its points, and the move between the ranking before it and the one after.
create temporary table lines_of on commit drop as
select p.pseudo, s.points, (substring(e.slug from 9))::int >= 7 as tonight,
       s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]' as perfect
from score_events s join profiles p on p.id = s.user_id join events e on e.id = s.event_id
where s.competition_id = 'e7e10000-0000-0000-0000-0000000000c1';
create temporary table expected on commit drop as
with t as (
  select pseudo,
         sum(points) filter (where tonight) as tonight_points,
         count(*) filter (where tonight and perfect) as tonight_perfect,
         sum(points) as all_points, count(*) filter (where perfect) as all_perfect,
         sum(points) filter (where not tonight) as before_points,
         count(*) filter (where not tonight and perfect) as before_perfect
  from lines_of group by pseudo
)
select pseudo, tonight_points::int as points,
       (rank() over (order by tonight_points desc, tonight_perfect desc))::int as rank,
       ((rank() over (order by before_points desc, before_perfect desc))
        - (rank() over (order by all_points desc, all_perfect desc)))::int as change
from t;
grant select on lines_of, expected to authenticated;

-- Rights ----------------------------------------------------------------------
select function_privs_are('public', 'evening_ranking', array['text[]', 'date', 'boolean'],
  'anon', array[]::text[], 'a visitor cannot read « Ce soir »');
select function_privs_are('public', 'evening_ranking', array['text[]', 'date', 'boolean'],
  'authenticated', array['EXECUTE'], 'a player may read « Ce soir »');

-- A player --------------------------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub',
  'e7e10000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
set local role authenticated;

select is(
  (select array_agg(distinct day) from evening_ranking(array['evening-test'], '2026-11-26')),
  array['2026-11-24'::date], 'without finals today, the last evening with points is shown');
select is(
  (select count(*)::int from evening_ranking(array['evening-test'], '2026-11-26')), 100,
  'one line per player of the evening, past 1 000 score lines');
select is_empty(
  $$select pseudo, points, rank, change from evening_ranking(array['evening-test'], '2026-11-26')
    except select pseudo, points, rank, change from expected$$,
  'every player gets the right points, rank and move of the evening');
select is(
  (select perfect_podiums from evening_ranking(array['evening-test'], '2026-11-26')
   where pseudo = 'Ev003'), 1, 'the perfect podiums of the evening count');
select is(
  (select count(*)::int from evening_ranking(array['evening-test'], '2026-11-25')), 100,
  'the night up to 6 am belongs to the evening before');
select is(
  (select count(*)::int from evening_ranking(array['evening-test'], '2026-11-23') where change is not null),
  0, 'on the first evening, nobody was ranked before: no move');
select is(
  (select array_agg(points order by line) from (
     select points, row_number() over () as line
     from evening_ranking(array['evening-test'], '2026-11-26')) x),
  (select array_agg(points order by rank, pseudo) from expected),
  'the lines come best first');
select is_empty(
  $$select * from evening_ranking(array['evening-test'], '2026-11-30', true)$$,
  'with finals tonight, the evening waits for their results');
select is_empty(
  $$select * from evening_ranking(array['evening-test'], '2026-11-22')$$,
  'nothing before the first evening with points');
select is_empty(
  $$select * from evening_ranking(array['no-such-competition'], '2026-11-26')$$,
  'nothing for an unknown competition');

-- A blocked player ------------------------------------------------------------
reset role;
update profiles set blocked_at = now() where id = 'e7e10000-0000-0000-0000-000000000002';
set local role authenticated;
select is(
  (select count(*)::int from evening_ranking(array['evening-test'], '2026-11-26')
   where pseudo = 'Ev002'), 0, 'a blocked player stays out of another player''s « Ce soir »');

select * from finish();
rollback;
