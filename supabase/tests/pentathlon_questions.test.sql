-- pgTAP: the championship pentathlon questions (#2339). Only an admin with a second factor sets
-- and publishes them; a player reads neither a draft (of the pentathlon or of its
-- competition, #2505) nor the right answer; always five questions,
-- 2 to 8 choices, bounded points; nothing changes after the publication, even for the owner of
-- the database; the lock follows the first event, also when its time changes before the start, and
-- never reopens once that event has started.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(46);

insert into auth.users (id, email) values
  ('7f230000-0000-0000-0000-000000000001', 'admin-penta@example.test'),
  ('7f230000-0000-0000-0000-000000000002', 'ana-penta@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('7f230000-0000-0000-0000-000000000001', 'Arbitre Penta', now(), true),
  ('7f230000-0000-0000-0000-000000000002', 'Ana Penta', now(), false);
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('7f23c000-0000-0000-0000-000000000001', 'mondiaux-penta-2031', 'Mondiaux Penta',
   current_date + 40, current_date + 48),
  ('7f23c000-0000-0000-0000-000000000002', 'meeting-sans-epreuve', 'Meeting sans épreuve',
   current_date + 40, current_date + 40);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('7f23e000-0000-0000-0000-000000000001', '7f23c000-0000-0000-0000-000000000001',
   'penta-100m', '100 m', 'F', now() + interval '40 days', now() + interval '40 days'),
  ('7f23e000-0000-0000-0000-000000000002', '7f23c000-0000-0000-0000-000000000001',
   'penta-200m', '200 m', 'F', now() + interval '42 days', now() + interval '42 days');

-- The five questions proposed by default, as the back-office sends them.
create function pg_temp.questions(p_change jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('label', 'Combien de médailles pour la France ?', 'answer_type', 'number',
      'help', 'Or, argent et bronze.', 'points', 1000, 'points_per_gap', 200) || p_change,
    jsonb_build_object('label', 'Quel pays en tête des médailles ?', 'answer_type', 'country',
      'points', 1000),
    jsonb_build_object('label', 'Combien de records du monde ?', 'answer_type', 'choice',
      'choices', jsonb_build_array('Aucun', 'Un seul', 'Deux', 'Trois ou plus'), 'points', 1000),
    jsonb_build_object('label', 'Qui repart avec le plus de médailles ?', 'answer_type', 'athlete',
      'points', 1000),
    jsonb_build_object('label', 'Quelle famille offre sa première médaille à la France ?',
      'answer_type', 'family', 'points', 1000))
$$;
grant execute on function pg_temp.questions(jsonb) to authenticated;

set local role authenticated;

-- An admin without the second factor.
select set_config('request.jwt.claims',
  '{"sub": "7f230000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal1"}', true);
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions())$$, '42501', null, 'an admin without the second factor does not save');
select throws_ok($$select admin_pentathlon('mondiaux-penta-2031')$$, '42501', null,
  'an admin without the second factor does not read a draft');
select throws_ok($$select admin_publish_pentathlon('mondiaux-penta-2031')$$, '42501', null,
  'an admin without the second factor does not publish');

-- The admin.
select set_config('request.jwt.claims',
  '{"sub": "7f230000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select is(admin_pentathlon('mondiaux-penta-2031'), null, 'no pentathlon before the first save');
select throws_ok($$select admin_publish_pentathlon('mondiaux-penta-2031')$$, 'FT107', null,
  'nothing to publish before the first save');
select throws_ok($$select admin_save_pentathlon('nulle-part', current_date, pg_temp.questions())$$,
  'FT004', null, 'an unknown competition is refused');
select lives_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions())$$, 'the admin saves the five proposed questions');
select is(jsonb_array_length(admin_pentathlon('mondiaux-penta-2031') -> 'questions'), 5,
  'the draft holds five questions');
select is(admin_pentathlon('mondiaux-penta-2031') -> 'questions' -> 2 -> 'choices',
  '["Aucun", "Un seul", "Deux", "Trois ou plus"]'::jsonb, 'the choices keep their order');
select lives_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"label": "Combien de médailles françaises ?", "points": 1500}'))$$,
  'the admin edits the draft');
select is((admin_pentathlon('mondiaux-penta-2031') -> 'questions' -> 0 ->> 'points')::int, 1500,
  'the edit replaces the previous draft');

-- Bounds.
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions() - 4)$$, 'FT104', null, 'four questions are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions() || (pg_temp.questions() -> 0))$$, 'FT104', null, 'six questions are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"answer_type": "choice", "choices": ["Oui"], "points_per_gap": null}'))$$,
  'FT105', null, 'a single choice is refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"answer_type": "choice", "choices": ["1","2","3","4","5","6","7","8","9"],
                      "points_per_gap": null}'))$$,
  'FT105', null, 'nine choices are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"answer_type": "choice", "choices": ["Deux", "deux "], "points_per_gap": null}'))$$,
  'FT105', null, 'the same choice twice is refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"points": 0}'))$$, '23514', null, 'zero points are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"points": 10001}'))$$, '23514', null, 'more than 10 000 points are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"points_per_gap": -1}'))$$, '23514', null,
  'negative points per gap are refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"label": "  "}'))$$, '23514', null, 'an empty question is refused');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions('{"answer_type": "free_text"}'))$$, '23514', null,
  'an unknown answer type is refused');

-- The player: no draft, no write.
select set_config('request.jwt.claims',
  '{"sub": "7f230000-0000-0000-0000-000000000002", "role": "authenticated", "aal": "aal2"}', true);
select is((select count(*) from bonus_questions
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 0,
  'a player does not read the questions of a draft');
select throws_ok($$select admin_publish_pentathlon('mondiaux-penta-2031')$$, '42501', null,
  'a player does not publish');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions())$$, '42501', null, 'a player does not save a draft');
select throws_ok($$insert into pentathlons (competition_id, opens_on, published_at)
  values ('7f23c000-0000-0000-0000-000000000002', current_date, now())$$, '42501', null,
  'a player writes no pentathlon');

-- Publication.
select set_config('request.jwt.claims',
  '{"sub": "7f230000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}', true);
select lives_ok($$select admin_save_pentathlon('meeting-sans-epreuve', current_date,
  pg_temp.questions())$$, 'a pentathlon without any event is saved as a draft');
select throws_ok($$select admin_publish_pentathlon('meeting-sans-epreuve')$$, 'FT106', null,
  'a pentathlon without an event to lock on is not published');
select lives_ok($$select admin_publish_pentathlon('mondiaux-penta-2031')$$,
  'the admin publishes the pentathlon');
select throws_ok($$select admin_save_pentathlon('mondiaux-penta-2031', current_date + 10,
  pg_temp.questions())$$, 'FT103', null, 'the admin no longer changes a published pentathlon');

-- The player reads the published questions, never the right answer.
select set_config('request.jwt.claims',
  '{"sub": "7f230000-0000-0000-0000-000000000002", "role": "authenticated", "aal": "aal2"}', true);
select is((select count(*) from bonus_questions
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 5,
  'a player reads the five published questions');
select throws_ok($$select correct_answers from bonus_questions limit 1$$, '42501', null,
  'a player never reads the right answer');

-- A published pentathlon stays hidden as long as its competition is a draft (#2505).
reset role;
update competitions set is_draft = true where slug = 'mondiaux-penta-2031';
set local role authenticated;
select is((select count(*) from pentathlons
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 0,
  'a player does not read the pentathlon of a competition still in draft');
select is((select count(*) from bonus_questions
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 0,
  'a player does not read the questions of a competition still in draft');
reset role;
update competitions set is_draft = false where slug = 'mondiaux-penta-2031';
set local role authenticated;
select is((select count(*) from pentathlons
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 1,
  'a player reads the pentathlon once its competition is published');
select is((select count(*) from bonus_questions
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 5,
  'a player reads the five questions once their competition is published');

-- Even the owner of the database does not change a published question; the lock follows the
-- first event until it starts.
reset role;
select throws_ok($$update bonus_questions set points = 10
  where competition_id = '7f23c000-0000-0000-0000-000000000001'$$, 'FT103', null,
  'a published question does not change, even for the owner of the database');
select throws_ok($$update pentathlons set opens_on = opens_on + 1
  where competition_id = '7f23c000-0000-0000-0000-000000000001'$$, 'FT103', null,
  'the opening of a published pentathlon does not change');
select throws_ok($$delete from bonus_questions
  where competition_id = '7f23c000-0000-0000-0000-000000000001'$$, 'FT103', null,
  'a published question is not deleted');
select lives_ok($$update bonus_questions set correct_answers = '{12}'
  where competition_id = '7f23c000-0000-0000-0000-000000000001' and position = 1$$,
  'the right answer is still set after the publication');
update events set starts_at = now() + interval '41 days', lock_at = now() + interval '41 days'
where id = '7f23e000-0000-0000-0000-000000000001';
select is(pentathlon_lock_at('7f23c000-0000-0000-0000-000000000001'),
  (select starts_at from events where id = '7f23e000-0000-0000-0000-000000000001'),
  'the lock follows the first event when its time changes');

-- The first event has started: the lock stays there, whatever happens to the timetable.
update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
where id = '7f23e000-0000-0000-0000-000000000001';
select is(pentathlon_lock_at('7f23c000-0000-0000-0000-000000000001'), now() - interval '1 hour',
  'the lock has passed once the first event has started');
update events set starts_at = now() + interval '1 day'
where id = '7f23e000-0000-0000-0000-000000000001';
select is(pentathlon_lock_at('7f23c000-0000-0000-0000-000000000001'), now() - interval '1 hour',
  'postponing a started event does not reopen the pentathlon');
delete from events where id = '7f23e000-0000-0000-0000-000000000001';
select is(pentathlon_lock_at('7f23c000-0000-0000-0000-000000000001'), now() - interval '1 hour',
  'deleting the started event does not reopen the pentathlon');
select throws_ok($$update pentathlons set locked_at = null
  where competition_id = '7f23c000-0000-0000-0000-000000000001'$$, 'FT103', null,
  'a lock that has passed is not lifted, even by the owner of the database');
update events set starts_at = now() - interval '2 minutes', lock_at = now() - interval '2 minutes'
where id = '7f23e000-0000-0000-0000-000000000002';
select lives_ok($$delete from competitions where id = '7f23c000-0000-0000-0000-000000000001'$$,
  'a competition already started is deleted with its published pentathlon');
select is((select count(*) from bonus_questions
           where competition_id = '7f23c000-0000-0000-0000-000000000001')::int, 0,
  'deleting the competition takes its published pentathlon along');

select * from finish();
rollback;
