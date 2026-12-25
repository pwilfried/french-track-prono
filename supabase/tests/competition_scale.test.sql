-- pgTAP: a competition is scored with the scale in force at its first lock (#1309); a correction
-- is the exception. Rolled back at the end.
begin;
select plan(45);

insert into auth.users (id, email) values
  ('c1309000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('c1309000-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c1309000-0000-0000-0000-000000000001', 'AdminBareme', now(), true),
  ('c1309000-0000-0000-0000-000000000002', 'JoueurBareme', now(), false);

-- « running » locked an hour ago (its second event is to come), « coming » locks tomorrow,
-- « over » ended last month, « empty » has no event yet.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c1309000-0000-0000-0000-00000000000a', 't1309-running', 'Running', current_date - 1, current_date + 2),
  ('c1309000-0000-0000-0000-00000000000b', 't1309-coming', 'Coming', current_date, current_date + 3),
  ('c1309000-0000-0000-0000-00000000000c', 't1309-over', 'Over', current_date - 40, current_date - 35),
  ('c1309000-0000-0000-0000-00000000000d', 't1309-empty', 'Empty', current_date, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c1309000-0000-0000-0000-00000000000a', 't1309-a1', '100 m', 'F', now(), now() - interval '1 hour'),
  ('c1309000-0000-0000-0000-00000000000a', 't1309-a2', '200 m', 'F', now() + interval '1 day', now() + interval '1 day'),
  ('c1309000-0000-0000-0000-00000000000b', 't1309-b1', '100 m', 'F', now() + interval '1 day', now() + interval '1 day'),
  ('c1309000-0000-0000-0000-00000000000c', 't1309-c1', '100 m', 'F', now() - interval '36 days', now() - interval '36 days');

create function pg_temp.scale(p_slug text, p_key text) returns numeric language sql as
  $$select value from competition_scale(p_slug) where key = p_key$$;
grant execute on function pg_temp.scale(text, text) to anon, authenticated;
create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', p_user), true)$$;
grant execute on function pg_temp.act_as(text) to authenticated;

select is((select count(*) from competition_scale('t1309-running')),
  (select count(*) from scoring_rules) + 2 * (select count(*) from disciplines),
  'a competition has every rule once, and two for each discipline');
select is_empty($$select * from competition_scale('t1309-unknown')$$, 'an unknown competition has none');

-- The values every check starts from, saved long ago.
update scoring_rules set value = 3 where key = 'exact_slot';
update scoring_rules set value = 1 where key = 'wrong_place';
update scale_versions set saved_at = now() - interval '100 days';

set local role authenticated;
select pg_temp.act_as('c1309000-0000-0000-0000-000000000001');
select lives_ok($$select admin_set_scoring_rule('exact_slot', 4)$$, 'the admin changes the scale');
select is(pg_temp.scale('t1309-running', 'exact_slot'), 3::numeric,
  'a change during a competition does not touch it');
select is(pg_temp.scale('t1309-coming', 'exact_slot'), 4::numeric,
  'the next competition takes it: before the first lock, it counts at once');
select is(pg_temp.scale('t1309-over', 'exact_slot'), 3::numeric, 'a past competition keeps its scale');
select is(pg_temp.scale('t1309-empty', 'exact_slot'), 4::numeric,
  'a competition without an event has the current scale');
select lives_ok($$select admin_set_scoring_rule('exact_slot', 6)$$, 'the admin changes it again');
select is(pg_temp.scale('t1309-coming', 'exact_slot'), 6::numeric, 'the last value saved wins');
select lives_ok($$select admin_set_scoring_rule('flair_bonus', 0)$$, '0 switches a bonus off');
-- The joker values (#1311) follow the same rule, within their bounds.
select lives_ok($$select admin_set_scoring_rule('joker_double', 2.5)$$, 'the admin changes a joker value');
select is(pg_temp.scale('t1309-running', 'joker_double'), 2::numeric,
  'a joker value changed during a competition does not touch it');
select is(pg_temp.scale('t1309-over', 'joker_double'), 2::numeric, 'nor a past one');
select is(pg_temp.scale('t1309-coming', 'joker_double'), 2.5, 'the next competition takes it');
select throws_ok($$select admin_set_scoring_rule('joker_double', 3.5)$$, '22023', null,
  'a joker value above its bounds is refused');
select throws_ok($$select admin_set_scoring_rule('joker_double', 1)$$, '22023', null,
  'a joker value below its bounds is refused');
select throws_ok($$select admin_set_scoring_rule('joker_sabotage', 52)$$, '22023', null,
  'a joker value between two steps is refused');
select lives_ok($$select admin_set_scoring_rule('joker_mirror', 0)$$, 'the mirror may add nothing');
select throws_ok($$select admin_correct_scale('t1309-running', '{"joker_chrono": 31}', 'Erreur', 'Titre', null)$$,
  '22023', null, 'a correction keeps the bounds too');
select throws_ok($$select admin_set_scoring_rule('exact_slot', 'NaN')$$, '22023', null,
  'a value is a number');

-- « Corriger une erreur ».
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 5}', '  ', 'Titre', null)$$,
  '22023', null, 'a correction needs a reason');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 5}', repeat('a', 201), 'Titre', null)$$,
  '22023', null, 'the reason has 200 characters at most');
select throws_ok($$select admin_correct_scale('t1309-running', '{}', 'Erreur', 'Titre', null)$$,
  '22023', null, 'a correction needs a value');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": "5"}', 'Erreur', 'Titre', null)$$,
  '22023', null, 'a corrected value is a number');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 5}', 'Erreur', ' ', null)$$,
  '22023', null, 'a correction is announced');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 5, "nope": 1}', 'Erreur', 'Titre', null)$$,
  'FT007', null, 'an unknown rule is refused');
select throws_ok($$select admin_correct_scale('t1309-unknown', '{"exact_slot": 5}', 'Erreur', 'Titre', null)$$,
  'P0002', null, 'an unknown competition is refused');
select throws_ok($$select admin_correct_scale('t1309-coming', '{"exact_slot": 5}', 'Erreur', 'Titre', null)$$,
  'FT126', null, 'before the first lock there is nothing to correct');
select throws_ok($$select admin_correct_scale('t1309-over', '{"exact_slot": 5}', 'Erreur', 'Titre', null)$$,
  'FT126', null, 'a competition over is not corrected');
select is(pg_temp.scale('t1309-running', 'exact_slot'), 3::numeric, 'a refusal leaves nothing behind');

select lives_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 5}', ' Faute de frappe ',
  'Barème corrigé', 'La bonne place vaut 5 points.')$$, 'the admin corrects the competition under way');
select is(pg_temp.scale('t1309-running', 'exact_slot'), 5::numeric, 'the competition takes the correction');
select is(pg_temp.scale('t1309-running', 'wrong_place'), 1::numeric, 'its other values stay');
select is(pg_temp.scale('t1309-coming', 'exact_slot'), 5::numeric, 'the next ones take it too');
select is(pg_temp.scale('t1309-over', 'exact_slot'), 3::numeric, 'a past one does not');
select lives_ok($$select admin_set_scoring_rule('exact_slot', 7)$$, 'the admin changes the scale after it');
select is(pg_temp.scale('t1309-running', 'exact_slot'), 5::numeric,
  'the correction holds after a later change');
select is((select count(*) from announcements where kind = 'scale' and title = 'Barème corrigé'),
  1::bigint, 'the players are told');

select pg_temp.act_as('c1309000-0000-0000-0000-000000000002');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 9}', 'Erreur', 'Titre', null)$$,
  '42501', null, 'a player corrects nothing');
select throws_ok('select * from scale_versions', '42501', null, 'the versions are not read directly');

reset role;
update events set starts_at = now() + interval '1 day', lock_at = now() + interval '1 day'
where slug = 't1309-a1';
select is(pg_temp.scale('t1309-running', 'exact_slot'), 5::numeric,
  'the correction holds even when the lock moves');
select results_eq(
  $$select before, after, reversible, reason from admin_actions
    where action = 'set_rule' and payload ->> 'competition' = 't1309-running'$$,
  $$values ('{"exact_slot": 3}'::jsonb, '{"exact_slot": 5}'::jsonb, false, 'Faute de frappe')$$,
  'the history keeps the values of the competition before and after, and the reason');
insert into scoring_rules (key, value, description) values ('t1309_rule', 2, 'Test');
update scoring_rules set value = 8 where key = 't1309_rule';
select is(pg_temp.scale('t1309-over', 't1309_rule'), 2::numeric,
  'a past competition takes the first value of a rule created since');

set local role anon;
select is(pg_temp.scale('t1309-running', 'exact_slot'), 5::numeric, 'a visitor reads the scale of a competition');
select throws_ok($$select admin_correct_scale('t1309-running', '{"exact_slot": 9}', 'Erreur', 'Titre', null)$$,
  '42501', null, 'a visitor corrects nothing');

select * from finish();
rollback;
