-- pgTAP: the 11 rules of the calculation keep their bounds in the database (#2550), whichever
-- function the admin calls. Rolled back at the end.
begin;
select plan(103);

insert into auth.users (id, email) values
  ('c2550000-0000-0000-0000-000000000001', 'admin2550@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2550000-0000-0000-0000-000000000001', 'AdminBornes', now(), true);
-- Under way: its scale can be corrected.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c2550000-0000-0000-0000-00000000000a', 't2550-running', 'Running', current_date - 1, current_date + 2);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c2550000-0000-0000-0000-00000000000a', 't2550-a1', '100 m', 'F', now(), now() - interval '1 hour');

-- The bounds, one unit past each of them, and a value between two units.
create temp table bounds (key text primary key, lowest numeric, highest numeric,
                          below numeric, above numeric, between_units numeric);
insert into bounds values
  ('exact_slot',        0,    10,  -1,   11,   3.5),
  ('wrong_place',       0,    5,   -1,   6,    1.5),
  ('perfect_podium',    0,    20,  -1,   21,   5.5),
  ('flair_bonus',       0,    10,  -1,   11,   2.5),
  ('flair_threshold',   0.05, 0.5, 0.04, 0.51, 0.155),
  ('flair_min_players', 3,    100, 2,    101,  5.5),
  ('odds_exact',        0,    5,   -1,   6,    3.5),
  ('odds_one_off',      0,    5,   -1,   6,    2.5),
  ('odds_two_off',      0,    5,   -1,   6,    1.5),
  ('mark_exact',        0,    10,  -1,   11,   0.5),
  ('mark_near',         0,    10,  -1,   11,   2.5);
grant select on bounds to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2550000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select throws_ok(format(f.call, b.key, v.value), '22023', null,
  format('%s refuses %s = %s', f.name, b.key, v.value))
from bounds b
cross join lateral (values (b.below), (b.above), (b.between_units)) v(value)
cross join (values
  ('admin_set_scale', $$select admin_set_scale(jsonb_build_object(%L, %s))$$),
  ('admin_set_scoring_rule', $$select admin_set_scoring_rule(%L, %s)$$),
  ('admin_correct_scale', $$select admin_correct_scale('t2550-running', jsonb_build_object(%L, %s),
                                                       'Erreur', 'Titre', null)$$)) f(name, call)
order by b.key, f.name, v.value;

select lives_ok($$select admin_set_scale((select jsonb_object_agg(key, lowest) from bounds))$$,
  'the lowest values are allowed');
select results_eq($$select key, value from scoring_rules join bounds using (key) order by key$$,
  $$select key, lowest from bounds order by key$$, 'and kept');
select lives_ok($$select admin_set_scale((select jsonb_object_agg(key, highest) from bounds))$$,
  'the highest values too');
select lives_ok($$select admin_set_scale('{"flair_threshold": 0.29}')$$,
  'the flair threshold goes by whole percent');

select * from finish();
rollback;
