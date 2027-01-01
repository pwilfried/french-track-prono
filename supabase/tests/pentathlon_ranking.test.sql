-- pgTAP: following the championship pentathlon, its ranking and its trophy (#2341). A right answer
-- is read once validated only; the ranking gives the points and the place of a player, never an
-- answer nor an account; a blocked or deleted player is not in it; ties share the place; the
-- general ranking and the leagues do not move.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(59);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('7f350000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.q(p_competition int, p_position int) returns uuid language sql immutable as $$
  select ('7f35d000-0000-0000-000' || p_competition || '-00000000000' || p_position)::uuid
$$;
create function pg_temp.sign_in(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.u(int) to anon, authenticated;
grant execute on function pg_temp.q(int, int) to anon, authenticated;
grant execute on function pg_temp.sign_in(int) to anon, authenticated;

-- 1 admin; 2 Ana and 3 Bob, tied; 4 Cleo, blocked; 5 Dan, no answer; 6 Eve, deleted; 7 Fay, third.
insert into auth.users (id, email)
select pg_temp.u(n), 'follow-' || n || '@example.test' from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), (array['Arbitre', 'Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Fay'])[n] || ' Follow',
       now(), n = 1
from generate_series(1, 7) n;

-- 1: started; 2: still open.
insert into competitions (id, slug, name, starts_on, ends_on)
select ('7f35c000-0000-0000-0000-00000000000' || n)::uuid, 'follow-' || n, 'Mondiaux ' || n,
       current_date, current_date + 9
from generate_series(1, 2) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at, round) values
  ('7f35e000-0000-0000-0000-000000000001', '7f35c000-0000-0000-0000-000000000001', 'follow-100m',
   '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour', 'final'),
  ('7f35e000-0000-0000-0000-000000000002', '7f35c000-0000-0000-0000-000000000002', 'follow-open',
   '100 m', 'F', now() + interval '1 day', now() + interval '1 day', 'final');
insert into athletes (id, slug, name, country_code, gender) values
  ('7f35a000-0000-0000-0000-000000000001', 'follow-elea', 'Éléa Follow', 'FRA', 'F'),
  ('7f35a000-0000-0000-0000-000000000002', 'follow-tavi', 'Tavi Follow', 'JAM', 'F');
insert into entries (event_id, athlete_id)
select '7f35e000-0000-0000-0000-000000000001', id from athletes where slug like 'follow-%';
insert into results (event_id, athlete_id, rank) values
  ('7f35e000-0000-0000-0000-000000000001', '7f35a000-0000-0000-0000-000000000002', 1);

insert into pentathlons (competition_id, opens_on)
select id, current_date - 2 from competitions where slug like 'follow-_';
insert into bonus_questions (id, competition_id, position, label, answer_type, choices, points,
                             points_per_gap)
select pg_temp.q(c.n, t.position), ('7f35c000-0000-0000-0000-00000000000' || c.n)::uuid,
       t.position, 'Question ' || t.position, t.type, t.choices, 1000, t.gap
from generate_series(1, 2) c(n)
cross join (values
  (1, 'number', null::text[], 200), (2, 'country', null, null),
  (3, 'choice', array['Aucun', 'Un seul'], null), (4, 'athlete', null, null),
  (5, 'yes_no', null, null)) t(position, type, choices, gap);
update pentathlons set published_at = now()
where competition_id::text like '7f35c000%';
insert into bonus_answers (question_id, user_id, answer) values
  (pg_temp.q(1, 1), pg_temp.u(2), '6'), (pg_temp.q(1, 2), pg_temp.u(2), 'KEN'),
  (pg_temp.q(1, 1), pg_temp.u(3), '6'),
  (pg_temp.q(1, 1), pg_temp.u(4), '6'), (pg_temp.q(1, 2), pg_temp.u(4), 'USA'),
  (pg_temp.q(1, 1), pg_temp.u(6), '6'),
  (pg_temp.q(1, 1), pg_temp.u(7), '5'),
  (pg_temp.q(2, 1), pg_temp.u(2), '6');
update profiles set blocked_at = now() where id = pg_temp.u(4);

-- A league of Ana and Bob, and points in the general ranking: they must not move.
insert into leagues (id, name, owner_id) values
  ('7f351000-0000-0000-0000-000000000001', 'Ligue Follow', pg_temp.u(2));
insert into league_members (league_id, user_id, role) values
  ('7f351000-0000-0000-0000-000000000001', pg_temp.u(2), 'owner'),
  ('7f351000-0000-0000-0000-000000000001', pg_temp.u(3), 'member');
insert into league_competitions (league_id, competition_id) values
  ('7f351000-0000-0000-0000-000000000001', '7f35c000-0000-0000-0000-000000000001');
insert into score_events (user_id, event_id, competition_id, points, detail, source, reason) values
  (pg_temp.u(3), '7f35e000-0000-0000-0000-000000000001', '7f35c000-0000-0000-0000-000000000001',
   7, '{"reasons": []}', 'prediction', 'prediction');
create function pg_temp.rankings() returns jsonb language sql stable security definer as $$
  select jsonb_build_object(
    'general', (select jsonb_agg(to_jsonb(r)) from public.ranking_page(array['follow-1']) r),
    'league', (select jsonb_agg(to_jsonb(r) order by r.user_id)
               from private.league_season_points('7f351000-0000-0000-0000-000000000001',
                 public.season_of(current_date + 9)) r),
    'lines', (select count(*) from public.score_events))
$$;
create temp table before_pentathlon as select pg_temp.rankings() as rankings;

select ok((select rankings #>> '{general,0,points}' = '7' and rankings #> '{league,1}' is not null
           from before_pentathlon), 'a general ranking and a league are there to compare');

-- Rights.
select ok(not has_function_privilege('anon', 'pentathlon_ranking(text, int, int)', 'execute'),
  'a visitor does not read the ranking of the pentathlon');
select ok(not has_function_privilege('authenticated', 'private.pentathlon_totals(uuid)', 'execute'),
  'the totals, with the accounts, are for the functions only');
select ok(not has_function_privilege('authenticated', 'private.pentathlon_finals(uuid)', 'execute'),
  'the podiums are read through the functions only');

set local role authenticated;

-- Before the lock: no right answer, no podium, no ranking.
select pg_temp.sign_in(2);
select is(my_pentathlon('follow-2') -> 'finals', '[]'::jsonb, 'no podium before the lock');
select is((select count(*) from pentathlon_ranking('follow-2')), 0::bigint,
  'who answered is not told before the lock');

-- Locked, nothing validated yet.
select is(my_pentathlon('follow-1') -> 'questions' -> 0 -> 'right_answers', 'null'::jsonb,
  'no right answer before its validation');
select is(my_pentathlon('follow-1') -> 'questions' -> 0 -> 'points_awarded', 'null'::jsonb,
  'nor any points');
select is(my_pentathlon('follow-1') -> 'finals' -> 0 -> 'medallists' -> 0 ->> 'name', 'Tavi Follow',
  'the podiums say where a question stands');
select is((select count(*) from pentathlon_ranking('follow-1')), 0::bigint,
  'no ranking before a first answer is validated');

-- The admin validates the first question: won or lost at once.
select pg_temp.sign_in(1);
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": 800}')$$, 'the first answer is validated');
select pg_temp.sign_in(7);
select is(my_pentathlon('follow-1') -> 'questions' -> 0 -> 'right_answers', '["6"]'::jsonb,
  'the right answer is read once validated');
select is(my_pentathlon('follow-1') -> 'questions' -> 0 -> 'points_awarded', '800'::jsonb,
  'with the player''s own points');
select is(my_pentathlon('follow-1') -> 'questions' -> 1 -> 'right_answers', 'null'::jsonb,
  'the other questions are still running');
select is(my_pentathlon('follow-1') -> 'ranked_at', 'null'::jsonb, 'the ranking is not final');

-- Eve deletes her account.
reset role;
delete from auth.users where id = pg_temp.u(6);
set local role authenticated;

-- The ranking: Ana and Bob tied, Fay third; not Cleo (blocked), Dan (no answer) nor Eve (deleted).
select pg_temp.sign_in(7);
select results_eq(
  $$select line_no, rank, pseudo, points, is_me, players from pentathlon_ranking('follow-1')$$,
  $$values (1, 1, 'Ana Follow'::text, 1000, false, 3), (2, 1, 'Bob Follow', 1000, false, 3),
           (3, 3, 'Fay Follow', 800, true, 3)$$,
  'ties share the place; a blocked or deleted player, or without an answer, is not ranked');
select is((select array_agg(k order by k) from (
    select jsonb_object_keys(to_jsonb(r)) k
    from (select * from pentathlon_ranking('follow-1') limit 1) r) x),
  array['bib_color', 'bib_number', 'is_me', 'line_no', 'outfit', 'players', 'points', 'pseudo', 'rank'],
  'a line gives neither an answer nor an account');
select results_eq($$select pseudo from pentathlon_ranking('follow-1', 0, 1)$$,
  $$values ('Ana Follow'::text), ('Fay Follow')$$,
  'a page holds the lines asked, and always the reader''s own');
select results_eq($$select pseudo from pentathlon_ranking('follow-1', 1, 1)$$,
  $$values ('Bob Follow'::text), ('Fay Follow')$$, 'the next page follows');
select is((select count(*) from pentathlon_ranking('follow-1', -5, 100000)), 3::bigint,
  'absurd bounds are brought back');
select is((select count(*) from bonus_answers where user_id <> pg_temp.u(7)), 0::bigint,
  'the answers of the others are not readable');
select ok(my_pentathlon('follow-1')::text not like '%KEN%', 'not even through the pentathlon');

-- The blocked player does not see themselves ranked; the player without an answer reads it all.
select pg_temp.sign_in(4);
select is((select count(*) from pentathlon_ranking('follow-1') where is_me), 0::bigint,
  'a blocked player is not ranked, even for themselves');
select pg_temp.sign_in(5);
select is((select count(*) from pentathlon_ranking('follow-1')), 3::bigint,
  'a player without an answer reads the ranking');
select is((select count(*) from pentathlon_ranking('nowhere')), 0::bigint,
  'nothing for an unknown competition');
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select is((select count(*) from pentathlon_ranking('follow-1')), 0::bigint,
  'nothing without an account');

-- The trophy: no winner before the final ranking, then every player tied first.
select pg_temp.sign_in(1);
create function pg_temp.facts() returns jsonb language sql stable as $$
  select admin_trophy_facts(season_of(current_date + 9)) -> 'pentathlons'
$$;
select ok(not pg_temp.facts() @> '[{"id": "7f35c000-0000-0000-0000-000000000001"}]',
  'no trophy to draw before the final ranking');
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 2), '{USA}',
    '{"KEN": 0, "USA": 1000}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 3), '{Aucun}', '{}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 4),
    '{7f35a000-0000-0000-0000-000000000002}', '{}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 5), '{no}', '{}'),
  admin_rank_pentathlon('follow-1')$$, 'the final ranking is computed');
select is((select x from jsonb_array_elements(pg_temp.facts()) x
           where x ->> 'id' = '7f35c000-0000-0000-0000-000000000001'),
  jsonb_build_object('id', '7f35c000-0000-0000-0000-000000000001', 'name', 'Mondiaux 1',
                     'winners', jsonb_build_array(pg_temp.u(2), pg_temp.u(3))),
  'the players tied first both win, the blocked player with more points does not');

-- An excluded cheater (#2504): Bob from the league, which has no pentathlon; Ana from the general
-- ranking, so from the pentathlon of the season and its trophy.
create function pg_temp.winners() returns jsonb language sql stable as $$
  select x -> 'winners' from jsonb_array_elements(pg_temp.facts()) x
  where x ->> 'id' = '7f35c000-0000-0000-0000-000000000001'
$$;
create function pg_temp.home() returns jsonb language sql stable as $$
  select c #> '{pentathlon,final}' from jsonb_array_elements(home_championship_games()) c
  where c ->> 'slug' = 'follow-1'
$$;
select lives_ok($$select set_config('test.league_exclusion', admin_exclude_from_ranking(
  array[pg_temp.u(3)], '7f351000-0000-0000-0000-000000000001', season_of(current_date + 9),
  'other')::text, true)$$,
  'the admin excludes Bob from a league');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(2), pg_temp.u(3)),
  'a league does not move the winners');
select lives_ok($$select admin_undo_action(current_setting('test.league_exclusion')::uuid)$$,
  'and this exclusion is undone');
select lives_ok($$select set_config('test.exclusion', admin_exclude_from_ranking(
  array[pg_temp.u(2)], null, season_of(current_date + 9), 'other')::text, true)$$,
  'the admin excludes Ana from the general ranking');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(3)), 'she wins no trophy');
select pg_temp.sign_in(2);
select results_eq($$select pseudo, rank, players from pentathlon_ranking('follow-1')$$,
  $$values ('Bob Follow'::text, 1, 2), ('Fay Follow', 2, 2)$$,
  'she is not ranked, even for herself, and the next ones move up');
select is(my_pentathlon('follow-1') -> 'questions' -> 0 -> 'points_awarded', '1000'::jsonb,
  'she keeps her points');
select is(pg_temp.home(), null, 'the home gives her no place');
select pg_temp.sign_in(7);
select is(pg_temp.home() - 'ranked_at', '{"points": 800, "rank": 2, "players": 2}'::jsonb,
  'and the others their new one');
select pg_temp.sign_in(1);
select lives_ok($$select admin_undo_action(current_setting('test.exclusion')::uuid)$$,
  'the exclusion is undone');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(2), pg_temp.u(3)), 'both win again');
select pg_temp.sign_in(7);
select is(pg_temp.home() - 'ranked_at', '{"points": 800, "rank": 3, "players": 3}'::jsonb,
  'and every place is back');
select pg_temp.sign_in(1);

select lives_ok($$select admin_replace_trophies(season_of(current_date + 9), jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.u(2), 'kind', 'pentathlon', 'metal', 'gold',
      'league_id', '7f35c000-0000-0000-0000-000000000001', 'league_name', 'Mondiaux 1',
      'animal', 'renard')), '[]', jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.u(2), 'kind', 'pentathlon', 'metal', 'gold',
      'league_id', '7f35c000-0000-0000-0000-000000000001', 'league_name', 'Mondiaux 1',
      'animal', 'renard')))$$, 'the trophy is stored and announced');
select is((select count(*) from admin_trophy_roll(season_of(current_date + 9))
           where kind = 'pentathlon'), 1::bigint, 'the roll shows it');
select is((select count(*) from admin_trophy_leagues(season_of(current_date + 9))
           where league_id = '7f35c000-0000-0000-0000-000000000001'), 0::bigint,
  'a championship is not a league of the filter');
select is(my_pentathlon('follow-1') -> 'people' -> 0 ->> 'name', 'Tavi Follow',
  'a right answer names its athlete');

-- Dan: every question is over, none answered.
select pg_temp.sign_in(5);
select ok(my_pentathlon('follow-1') ->> 'ranked_at' is not null, 'the ranking is final');
select is((select count(*) from jsonb_array_elements(my_pentathlon('follow-1') -> 'questions') x
           where x -> 'right_answers' = 'null'::jsonb), 0::bigint, 'the five right answers are read');
select is((select count(*) from trophies where kind = 'pentathlon'), 0::bigint,
  'the trophy of a player of no common league is not readable');
select pg_temp.sign_in(2);
select is((select league_name from trophies where kind = 'pentathlon' and user_id = pg_temp.u(2)),
  'Mondiaux 1', 'the winner reads their trophy');

-- A correction moves the ranking and its winners.
select pg_temp.sign_in(1);
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{5}',
  '{"6": 800, "5": 1000}')$$, 'the admin corrects an answer');
select results_eq($$select pseudo, rank from pentathlon_ranking('follow-1')$$,
  $$values ('Fay Follow'::text, 1), ('Ana Follow', 2), ('Bob Follow', 2)$$,
  'the ranking follows the correction');
select is((select x -> 'winners' from jsonb_array_elements(pg_temp.facts()) x
           where x ->> 'id' = '7f35c000-0000-0000-0000-000000000001'),
  jsonb_build_array(pg_temp.u(7)), 'and so does the winner');

-- The championship moves to the next season (#2364): its game follows it, once, answers closed.
create function pg_temp.seasons_won() returns int[] language sql stable as $$
  select array_agg(s - season_of(current_date + 9) order by s)
  from generate_series(season_of(current_date + 9) - 1, season_of(current_date + 9) + 2) s
  where admin_trophy_facts(s) -> 'pentathlons'
        @> '[{"id": "7f35c000-0000-0000-0000-000000000001"}]'
$$;
grant execute on function pg_temp.seasons_won() to authenticated;
select is(pg_temp.seasons_won(), '{0}'::int[], 'the trophy is won in one season only');
reset role;
update competitions set ends_on = ends_on + interval '1 year' where slug = 'follow-1';
set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.seasons_won(), '{1}'::int[],
  'put off to the next season, it is won there, and no longer in the first one');
select results_eq($$select pseudo, rank, points from pentathlon_ranking('follow-1')$$,
  $$values ('Fay Follow'::text, 1, 1000), ('Ana Follow', 2, 800), ('Bob Follow', 2, 800)$$,
  'the ranking keeps the same points');
select pg_temp.sign_in(5);
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 5), 'no')$$, 'FT109', null,
  'the change of season does not open the answers again');
reset role;
update competitions set ends_on = ends_on - interval '1 year' where slug = 'follow-1';
set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.seasons_won(), '{0}'::int[], 'and it comes back with the championship');

-- Nobody wins with no points at all.
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{99}',
  '{"6": 0, "5": 0}')$$, 'an answer nobody was near');

reset role;
select is(pg_temp.rankings(), (select rankings from before_pentathlon),
  'neither the general ranking nor the league moved');

select * from finish();
rollback;
