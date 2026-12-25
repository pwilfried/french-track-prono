-- pgTAP: a player's answers to the championship pentathlon (#1833). Read and answered only between
-- the opening and the start of the first event; one answer at a time, checked against its question;
-- a player reads and writes their own answers only, never points_awarded nor the right answer.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(54);

insert into auth.users (id, email) values
  ('7f330000-0000-0000-0000-000000000001', 'ana-answers@example.test'),
  ('7f330000-0000-0000-0000-000000000002', 'bob-answers@example.test'),
  ('7f330000-0000-0000-0000-000000000003', 'blocked-answers@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('7f330000-0000-0000-0000-000000000001', 'Ana Answers', now()),
  ('7f330000-0000-0000-0000-000000000002', 'Bob Answers', now()),
  ('7f330000-0000-0000-0000-000000000003', 'Blocked Answers', now());
update profiles set blocked_at = now() where id = '7f330000-0000-0000-0000-000000000003';

insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('7f33c000-0000-0000-0000-000000000001', 'answers-open', 'Mondiaux ouverts',
   current_date + 5, current_date + 9, false),
  ('7f33c000-0000-0000-0000-000000000002', 'answers-soon', 'Mondiaux à venir',
   current_date + 60, current_date + 69, false),
  ('7f33c000-0000-0000-0000-000000000003', 'answers-unpublished', 'Mondiaux au brouillon',
   current_date + 5, current_date + 9, false),
  ('7f33c000-0000-0000-0000-000000000004', 'answers-draft', 'Compétition au brouillon',
   current_date + 5, current_date + 9, true);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('7f33e000-0000-0000-0000-00000000000' || n)::uuid,
       ('7f33c000-0000-0000-0000-00000000000' || n)::uuid, 'answers-100m-' || n, '100 m', 'F',
       now() + d * interval '1 day', now() + d * interval '1 day'
from (values (1, 5), (2, 60), (3, 5), (4, 5)) v(n, d);
insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('7f33a000-0000-0000-0000-000000000001', 'answers-elea', 'Éléa Démo', 'FRA', 'F', 10),
  ('7f33a000-0000-0000-0000-000000000002', 'answers-tavi', 'Tavi Démo', 'JAM', 'F', 90),
  ('7f33a000-0000-0000-0000-000000000003', 'answers-outside', 'Outside Démo', 'JAM', 'F', 95);
insert into entries (event_id, athlete_id) values
  ('7f33e000-0000-0000-0000-000000000001', '7f33a000-0000-0000-0000-000000000001'),
  ('7f33e000-0000-0000-0000-000000000001', '7f33a000-0000-0000-0000-000000000002');

-- The same six kinds of question everywhere; a competition holds five of them.
insert into pentathlons (competition_id, opens_on)
select id, case when slug = 'answers-soon' then current_date + 30 else current_date - 2 end
from competitions where slug like 'answers-%';
create function pg_temp.q(p_competition int, p_position int) returns uuid language sql immutable as $$
  select ('7f33d000-0000-0000-000' || p_competition || '-00000000000' || p_position)::uuid
$$;
grant execute on function pg_temp.q(int, int) to anon, authenticated;
insert into bonus_questions (id, competition_id, position, label, answer_type, choices, points,
                             points_per_gap, correct_answers)
select pg_temp.q(c.n, t.position),
       ('7f33c000-0000-0000-0000-00000000000' || c.n)::uuid, t.position, 'Question ' || t.position,
       t.type, t.choices, 1000, t.gap, array['secret-answer']
from generate_series(1, 4) c(n)
cross join (values
  (1, 'number', null::text[], 200), (2, 'country', null, null),
  (3, 'choice', array['Aucun', 'Un seul'], null), (4, 'athlete', null, null),
  (5, 'family', null, null)) t(position, type, choices, gap);
update bonus_questions set answer_type = 'yes_no' where id = pg_temp.q(2, 5);
update pentathlons set published_at = now()
where competition_id <> '7f33c000-0000-0000-0000-000000000003';

-- Rights.
select ok(not has_function_privilege('anon', 'my_pentathlon(text)', 'execute'),
  'a visitor does not read the pentathlon');
select ok(not has_function_privilege('anon', 'answer_pentathlon(uuid, text)', 'execute'),
  'a visitor does not answer');
select ok(not has_function_privilege('anon', 'pentathlon_athletes(text, text, text[])', 'execute'),
  'a visitor does not search its athletes');
select ok(not has_function_privilege('authenticated', 'private.open_pentathlon(uuid)', 'execute'),
  'the opening check is for the functions only');
select ok(not has_table_privilege('anon', 'bonus_answers', 'select'),
  'a visitor reads no answer');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "7f330000-0000-0000-0000-000000000001", "role": "authenticated"}', true);

-- Reading.
select is(jsonb_array_length(my_pentathlon('answers-open') -> 'questions'), 5,
  'a player reads the five questions once open');
select is(my_pentathlon('answers-open') -> 'questions' -> 2 ->> 'label', 'Question 3',
  'the questions keep their order');
select ok(my_pentathlon('answers-open')::text not like '%secret-answer%',
  'the right answer is never given');
select is((my_pentathlon('answers-open') ->> 'lock_at')::timestamptz, now() + interval '5 days',
  'the lock is the start of the first event');
select is(my_pentathlon('answers-soon'), null, 'nothing before the opening');
select is(my_pentathlon('answers-unpublished'), null, 'nothing before the publication');
select is(my_pentathlon('answers-draft'), null, 'nothing of a draft competition');
select is(my_pentathlon('answers-nowhere'), null, 'nothing of an unknown competition');

-- Answering, one question at a time.
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 1), '6')$$, 'a number is saved');
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 1), '0')$$, 'and changed, zero included');
select is(my_pentathlon('answers-open') -> 'questions' -> 0 ->> 'answer', '0',
  'the player reads their last answer');
select is(my_pentathlon('answers-open') -> 'questions' -> 1 ->> 'answer', null,
  'a question left out has no answer');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '-1')$$, 'FT110', null,
  'a negative number is refused');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '1000')$$, 'FT110', null,
  'a number over 999 is refused');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '06')$$, 'FT110', null,
  'a number has one writing only');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), E'6\n')$$, 'FT110', null,
  'a number followed by a line break is refused');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '')$$, 'FT110', null,
  'an empty answer is refused');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), null)$$, 'FT110', null,
  'a null answer is refused');
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 2), 'KEN')$$, 'a country is saved');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 2), 'Kenya')$$, 'FT110', null,
  'a country is a code');
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 3), 'Un seul')$$, 'a choice is saved');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 3), 'Douze')$$, 'FT110', null,
  'a choice not proposed is refused');
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 4),
  '7f33a000-0000-0000-0000-000000000002')$$, 'an athlete of the competition is saved');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 4),
  '7f33a000-0000-0000-0000-000000000003')$$, 'FT110', null,
  'an athlete who is not entered is refused');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 4), 'Tavi')$$, 'FT110', null,
  'an athlete is an id');
select is(my_pentathlon('answers-open') -> 'questions' -> 3 -> 'athlete' ->> 'name', 'Tavi Démo',
  'the name of the athlete comes with the answer');
select lives_ok($$select answer_pentathlon(pg_temp.q(1, 5), 'none')$$,
  '« no family » is an answer');
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 5), 'licorne')$$, 'FT110', null,
  'an unknown family is refused');

-- Not open.
select throws_ok($$select answer_pentathlon(pg_temp.q(2, 5), 'yes')$$, 'FT108', null,
  'no answer before the opening');
select throws_ok($$select answer_pentathlon(pg_temp.q(3, 1), '6')$$, 'FT108', null,
  'no answer before the publication');
select throws_ok($$select answer_pentathlon(pg_temp.q(4, 1), '6')$$, 'FT108', null,
  'no answer on a draft competition');
select throws_ok($$select answer_pentathlon('7f33d000-0000-0000-0000-000000000099', '6')$$,
  'FT108', null, 'no answer to an unknown question');

-- Never around the function.
select throws_ok($$insert into bonus_answers (question_id, user_id, answer)
  values (pg_temp.q(2, 1), '7f330000-0000-0000-0000-000000000001', '6')$$, '42501', null,
  'a player does not insert an answer directly');
select throws_ok($$update bonus_answers set points_awarded = 5000$$, '42501', null,
  'a player never writes their points');
select throws_ok($$delete from bonus_answers$$, '42501', null,
  'a player does not delete an answer directly');

-- The athletes of the competition.
select is((select array_agg(name) from pentathlon_athletes('answers-open', '', '{}')),
  array['Tavi Démo', 'Éléa Démo'], 'the entered athletes, the best known first');
select is((select array_agg(name) from pentathlon_athletes('answers-open', 'elea', '{}')),
  array['Éléa Démo'], 'a search without accents finds the name');
select is((select array_agg(name) from pentathlon_athletes('answers-open', 'jama', '{JAM}')),
  array['Tavi Démo'], 'a search by country finds its athletes');
select is((select disciplines from pentathlon_athletes('answers-open', 'elea', '{}')),
  array['100 m'], 'an athlete comes with their events there');
select is((select count(*) from pentathlon_athletes('answers-soon', '', '{}'))::int, 0,
  'no athlete before the opening');
select throws_ok($$select * from pentathlon_athletes('answers-open', repeat('a', 41), '{}')$$,
  '22023', null, 'a search is bounded');

-- Another player, a blocked player.
select set_config('request.jwt.claims',
  '{"sub": "7f330000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is((select count(*) from bonus_answers)::int, 0, 'a player reads nobody else''s answers');
select is(my_pentathlon('answers-open') -> 'questions' -> 0 ->> 'answer', null,
  'nor through the page');
select set_config('request.jwt.claims',
  '{"sub": "7f330000-0000-0000-0000-000000000003", "role": "authenticated"}', true);
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '6')$$, 'FT014', null,
  'a blocked player does not answer');

-- An athlete someone answered is not deleted.
reset role;
select ok('predictions' = any (private.athlete_uses('7f33a000-0000-0000-0000-000000000002')),
  'an athlete given as an answer is in use');

-- The first event starts: locked, still readable; moving the event later reopens nothing.
update events set starts_at = now(), lock_at = now()
where id = '7f33e000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "7f330000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 1), '7')$$, 'FT109', null,
  'no answer from the start of the first event');
select is(my_pentathlon('answers-open') -> 'questions' -> 0 ->> 'answer', '0',
  'a player still reads their answers after the lock');
reset role;
update events set starts_at = now() + interval '1 day', lock_at = now() + interval '1 day'
where id = '7f33e000-0000-0000-0000-000000000001';
set local role authenticated;
select throws_ok($$select answer_pentathlon(pg_temp.q(1, 2), 'USA')$$, 'FT109', null,
  'postponing the first event once started reopens nothing');
select is((select count(*) from bonus_answers)::int, 5, 'the five answers are kept');

select * from finish();
rollback;
