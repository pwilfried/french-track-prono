-- pgTAP: the right answers of the championship pentathlon and its points (#2340). Only an admin
-- with a second factor validates and computes, once the first event has started; a player never
-- writes points_awarded nor reads a right answer; a correction gives new points and is logged; the
-- same answers again change nothing.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(56);

insert into auth.users (id, email) values
  ('7f340000-0000-0000-0000-000000000001', 'admin-right@example.test'),
  ('7f340000-0000-0000-0000-000000000002', 'ana-right@example.test'),
  ('7f340000-0000-0000-0000-000000000003', 'bob-right@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('7f340000-0000-0000-0000-000000000001', 'Arbitre Right', now(), true),
  ('7f340000-0000-0000-0000-000000000002', 'Ana Right', now(), false),
  ('7f340000-0000-0000-0000-000000000003', 'Bob Right', now(), false);
-- 1: started; 2: still open; 3: never published.
insert into competitions (id, slug, name, starts_on, ends_on)
select ('7f34c000-0000-0000-0000-00000000000' || n)::uuid, 'right-' || n, 'Mondiaux ' || n,
       current_date, current_date + 9
from generate_series(1, 3) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at, round) values
  ('7f34e000-0000-0000-0000-000000000001', '7f34c000-0000-0000-0000-000000000001', 'right-100m',
   '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour', 'final'),
  ('7f34e000-0000-0000-0000-000000000004', '7f34c000-0000-0000-0000-000000000001', 'right-heats',
   '100 m', 'M', now() - interval '1 hour', now() - interval '1 hour', 'series'),
  ('7f34e000-0000-0000-0000-000000000002', '7f34c000-0000-0000-0000-000000000002', 'right-open',
   '100 m', 'F', now() + interval '1 day', now() + interval '1 day', 'final'),
  ('7f34e000-0000-0000-0000-000000000003', '7f34c000-0000-0000-0000-000000000003', 'right-draft',
   '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour', 'final');
insert into athletes (id, slug, name, country_code, gender) values
  ('7f34a000-0000-0000-0000-000000000001', 'right-elea', 'Éléa Démo', 'FRA', 'F'),
  ('7f34a000-0000-0000-0000-000000000002', 'right-tavi', 'Tavi Démo', 'JAM', 'F'),
  ('7f34a000-0000-0000-0000-000000000003', 'right-outside', 'Outside Démo', 'JAM', 'F'),
  ('7f34a000-0000-0000-0000-000000000004', 'right-twin', 'Tavi Demo', 'JAM', 'F');
insert into entries (event_id, athlete_id) values
  ('7f34e000-0000-0000-0000-000000000001', '7f34a000-0000-0000-0000-000000000001'),
  ('7f34e000-0000-0000-0000-000000000001', '7f34a000-0000-0000-0000-000000000002');
insert into results (event_id, athlete_id, rank) values
  ('7f34e000-0000-0000-0000-000000000001', '7f34a000-0000-0000-0000-000000000002', 1),
  ('7f34e000-0000-0000-0000-000000000001', '7f34a000-0000-0000-0000-000000000001', 2);

insert into pentathlons (competition_id, opens_on)
select id, current_date - 2 from competitions where slug like 'right-_';
create function pg_temp.q(p_competition int, p_position int) returns uuid language sql immutable as $$
  select ('7f34d000-0000-0000-000' || p_competition || '-00000000000' || p_position)::uuid
$$;
grant execute on function pg_temp.q(int, int) to anon, authenticated;
insert into bonus_questions (id, competition_id, position, label, answer_type, choices, points,
                             points_per_gap)
select pg_temp.q(c.n, t.position), ('7f34c000-0000-0000-0000-00000000000' || c.n)::uuid,
       t.position, 'Question ' || t.position, t.type, t.choices, 1000, t.gap
from generate_series(1, 3) c(n)
cross join (values
  (1, 'number', null::text[], 200), (2, 'country', null, null),
  (3, 'choice', array['Aucun', 'Un seul'], null), (4, 'athlete', null, null),
  (5, 'yes_no', null, null)) t(position, type, choices, gap);
update pentathlons set published_at = now()
where competition_id <> '7f34c000-0000-0000-0000-000000000003';
-- Ana answers everything, Bob the first question only (an incomplete pentathlon).
insert into bonus_answers (question_id, user_id, answer) values
  (pg_temp.q(1, 1), '7f340000-0000-0000-0000-000000000002', '6'),
  (pg_temp.q(1, 2), '7f340000-0000-0000-0000-000000000002', 'KEN'),
  (pg_temp.q(1, 3), '7f340000-0000-0000-0000-000000000002', 'Aucun'),
  (pg_temp.q(1, 4), '7f340000-0000-0000-0000-000000000002', '7f34a000-0000-0000-0000-000000000002'),
  (pg_temp.q(1, 5), '7f340000-0000-0000-0000-000000000002', 'no'),
  (pg_temp.q(1, 1), '7f340000-0000-0000-0000-000000000003', '5');
create function pg_temp.points(p_position int, p_user int) returns int language sql stable
security definer as $$
  select points_awarded from public.bonus_answers
  where question_id = pg_temp.q(1, p_position)
    and user_id = ('7f340000-0000-0000-0000-00000000000' || p_user)::uuid
$$;
grant execute on function pg_temp.points(int, int) to authenticated;

-- Rights.
select ok(not has_function_privilege('anon', 'admin_pentathlon_answers(text)', 'execute'),
  'a visitor does not read the right answers');
select ok(not has_function_privilege('anon',
  'admin_validate_pentathlon_answer(uuid, text[], jsonb)', 'execute'),
  'a visitor does not validate an answer');
select ok(not has_function_privilege('anon', 'admin_rank_pentathlon(text)', 'execute'),
  'a visitor does not compute the ranking');
select ok(not has_function_privilege('authenticated',
  'private.is_pentathlon_answer(bonus_questions, text)', 'execute'),
  'the rule of an answer is for the functions only');
select ok(not has_function_privilege('authenticated',
  'private.pentathlon_answers_text(bonus_questions, text[])', 'execute'),
  'the text of the Historique is for the functions only');

set local role authenticated;

-- A player, then an admin without the second factor.
select set_config('request.jwt.claims',
  '{"sub": "7f340000-0000-0000-0000-000000000002", "role": "authenticated", "aal": "aal2"}', true);
select throws_ok($$select admin_pentathlon_answers('right-1')$$, '42501', null,
  'a player does not read the page of the right answers');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": 0}')$$, '42501', null, 'a player does not validate an answer');
select throws_ok($$select admin_rank_pentathlon('right-1')$$, '42501', null,
  'a player does not compute the ranking');
select throws_ok($$update bonus_answers set points_awarded = 1000$$, '42501', null,
  'a player never writes their points');
select throws_ok($$insert into bonus_answers (question_id, user_id, answer, points_awarded)
  values (pg_temp.q(2, 1), '7f340000-0000-0000-0000-000000000002', '6', 1000)$$, '42501', null,
  'nor with a new answer');
select throws_ok($$update bonus_questions set correct_answers = '{6}'$$, '42501', null,
  'a player does not write a right answer');
select throws_ok($$update pentathlons set ranked_at = now()$$, '42501', null,
  'a player does not mark the ranking as computed');
select set_config('request.jwt.claims',
  '{"sub": "7f340000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok($$select admin_pentathlon_answers('right-1')$$, '42501', null,
  'an admin without the second factor does not read the right answers');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": 0}')$$, '42501', null,
  'an admin without the second factor does not validate');
select throws_ok($$select admin_rank_pentathlon('right-1')$$, '42501', null,
  'an admin without the second factor does not compute the ranking');

-- The admin reads the page.
select set_config('request.jwt.claims',
  '{"sub": "7f340000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select is((admin_pentathlon_answers('right-1') ->> 'players')::int, 2,
  'an incomplete pentathlon counts among the players who answered');
select is(admin_pentathlon_answers('right-1') -> 'questions' -> 0 -> 'given', '["5", "6"]'::jsonb,
  'the different answers given come with their question');
select ok(admin_pentathlon_answers('right-1')::text not like '%7f340000-%',
  'no player is named');
select is(jsonb_array_length(admin_pentathlon_answers('right-1') -> 'finals'), 1,
  'only the finals give medals');
select is(admin_pentathlon_answers('right-1') -> 'finals' -> 0 ->> 'family', 'sprint',
  'a final comes with its family');
select is(admin_pentathlon_answers('right-1') -> 'finals' -> 0 -> 'medallists' -> 1,
  '{"id": "7f34a000-0000-0000-0000-000000000001", "name": "Éléa Démo", "country_code": "FRA",
    "rank": 2, "team": false}'::jsonb, 'and its medallists in order');
select is(admin_pentathlon_answers('right-3'), null, 'nothing while it is not published');
select throws_ok($$select admin_pentathlon_answers('nulle-part')$$, 'FT004', null,
  'an unknown competition is refused');

-- What is refused.
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(2, 1), '{6}', '{}')$$,
  'FT111', null, 'no right answer while the players can still answer');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(3, 1), '{6}', '{}')$$,
  'FT107', null, 'no right answer before the publication');
select throws_ok($$select admin_validate_pentathlon_answer('7f34d000-0000-0000-0000-000000000099',
  '{6}', '{}')$$, 'FT107', null, 'an unknown question is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{}', '{}')$$,
  'FT110', null, 'no right answer at all is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), null, '{}')$$,
  'FT110', null, 'null is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{5,6}',
  '{"6": 1000, "5": 1000}')$$, 'FT110', null, 'two numbers are refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 2), '{KEN,KEN}',
  '{"KEN": 1000}')$$, 'FT110', null, 'the same answer twice is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 4),
  '{7f34a000-0000-0000-0000-000000000003}',
  '{"7f34a000-0000-0000-0000-000000000002": 0}')$$, 'FT110', null,
  'an athlete who is not entered is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000}')$$, '22023', null, 'an answer given without its points is refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1001, "5": 0}')$$, '22023', null, 'more points than the question gives are refused');
select throws_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": -200}')$$, '22023', null, 'points below zero are refused');
select throws_ok($$select admin_rank_pentathlon('right-1')$$, 'FT112', null,
  'no final ranking while an answer is to validate');
select throws_ok($$select admin_rank_pentathlon('right-3')$$, 'FT107', null,
  'no final ranking of a pentathlon never published');

-- Validating, then the same again, then a correction.
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": 800}')$$, 'the admin validates the right answer');
select is(array[pg_temp.points(1, 2), pg_temp.points(1, 3)], array[1000, 800],
  'every player gets the points of their answer');
select is(pg_temp.points(2, 2), null, 'a question not validated gives no points yet');
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{6}',
  '{"6": 1000, "5": 800}')$$, 'the same answer is validated again');
select is((select count(*) from admin_actions where action = 'set_pentathlon_answer')::int, 1,
  'which is not a new line of the Historique');
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 1), '{5}',
  '{"6": 800, "5": 1000}')$$, 'the admin corrects the answer');
select is(array[pg_temp.points(1, 2), pg_temp.points(1, 3)], array[800, 1000],
  'a correction gives new points');
select is((select count(*) from admin_actions where action = 'set_pentathlon_answer'
           and before = '{"1_number": "6"}' and after = '{"1_number": "5"}'
           and admin_id = '7f340000-0000-0000-0000-000000000001')::int, 1,
  'and is noted in the Historique, before and after');

-- The four others, a tie on the athletes, then the final ranking.
select lives_ok($$select admin_validate_pentathlon_answer(pg_temp.q(1, 2), '{USA}', '{"KEN": 0}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 3), '{Aucun}', '{"Aucun": 1000}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 5), '{no}', '{"no": 1000}'),
  admin_validate_pentathlon_answer(pg_temp.q(1, 4),
    '{7f34a000-0000-0000-0000-000000000001,7f34a000-0000-0000-0000-000000000002}',
    '{"7f34a000-0000-0000-0000-000000000002": 1000}')$$, 'the four others, two athletes in a tie');
select is((select after ->> '4_athlete' from admin_actions
           where action = 'set_pentathlon_answer' and after ? '4_athlete'), 'Éléa Démo, Tavi Démo',
  'the Historique names the athletes');
select is(jsonb_array_length(admin_pentathlon_answers('right-1') -> 'athletes'), 2,
  'the page names them too');
select lives_ok($$select admin_rank_pentathlon('right-1')$$, 'the final ranking is computed');
select lives_ok($$select admin_rank_pentathlon('right-1')$$, 'and computed again');
select is((select count(*) from admin_actions where action = 'rank_pentathlon')::int, 1,
  'which changes nothing');

-- The player: their own points only, never the right answers.
select set_config('request.jwt.claims',
  '{"sub": "7f340000-0000-0000-0000-000000000003", "role": "authenticated", "aal": "aal2"}', true);
select is((select array_agg(points_awarded) from bonus_answers), array[1000],
  'a player reads their own points only, for what they answered');
select throws_ok($$select correct_answers from bonus_questions limit 1$$, '42501', null,
  'a player never reads the right answers');

-- A right answer keeps its athlete; a merge moves it.
reset role;
select ok('predictions' = any (private.athlete_uses('7f34a000-0000-0000-0000-000000000001')),
  'an athlete who is a right answer is in use');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "7f340000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select lives_ok($$select admin_merge_athlete('7f34a000-0000-0000-0000-000000000002',
  '7f34a000-0000-0000-0000-000000000004')$$, 'an athlete who is a right answer is merged');
reset role;
select ok((select correct_answers @> '{7f34a000-0000-0000-0000-000000000001,7f34a000-0000-0000-0000-000000000004}'
             and cardinality(correct_answers) = 2
           from bonus_questions where id = pg_temp.q(1, 4)),
  'the right answers follow the athlete kept');
select is((select answer from bonus_answers where question_id = pg_temp.q(1, 4)),
  '7f34a000-0000-0000-0000-000000000004', 'and so do the players'' answers');

select * from finish();
rollback;
