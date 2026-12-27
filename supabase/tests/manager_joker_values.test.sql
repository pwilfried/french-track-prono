-- pgTAP: the values of the Manager jokers (#2377): bounded, set by an admin only, counted from the
-- next competition on, kept in the history. Rolled back at the end.
begin;
select plan(23);

insert into auth.users (id, email) values
  ('c2377000-0000-0000-0000-000000000001', 'admin2377@example.test'),
  ('c2377000-0000-0000-0000-000000000002', 'player2377@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2377000-0000-0000-0000-000000000001', 'AdminValeurs', now(), true),
  ('c2377000-0000-0000-0000-000000000002', 'JoueurValeurs', now(), false);

-- « over » locked long ago, before these rules existed; « coming » locks tomorrow.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c2377000-0000-0000-0000-00000000000a', 't2377-over', 'Over', '2020-01-01', '2020-01-02'),
  ('c2377000-0000-0000-0000-00000000000b', 't2377-coming', 'Coming', current_date, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c2377000-0000-0000-0000-00000000000a', 't2377-a1', '100 m', 'F', '2020-01-01', '2020-01-01'),
  ('c2377000-0000-0000-0000-00000000000b', 't2377-b1', '100 m', 'F', now() + interval '1 day', now() + interval '1 day');

create function pg_temp.scale(p_slug text, p_key text) returns numeric language sql as
  $$select value from competition_scale(p_slug) where key = p_key$$;
grant execute on function pg_temp.scale(text, text) to anon, authenticated;
create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', p_user), true)$$;
grant execute on function pg_temp.act_as(text) to authenticated;

select results_eq(
  $$select key, value, min_value, max_value, step from scoring_rules
    where key in ('joker_captain', 'joker_personal_best', 'joker_false_start', 'joker_home_advantage')
    order by key$$,
  $$values ('joker_captain', 2::numeric, 1.5, 3::numeric, 0.5),
           ('joker_false_start', 50, 25, 75, 5),
           ('joker_home_advantage', 5, 1, 15, 1),
           ('joker_personal_best', 2, 1.5, 3, 0.5)$$,
  'the first values are those the matchdays were played with');

set local role authenticated;
select pg_temp.act_as('c2377000-0000-0000-0000-000000000001');
select lives_ok($$select admin_set_scale('{"joker_captain": 2.5}')$$, 'the admin changes a value');
select is(pg_temp.scale('t2377-over', 'joker_captain'), 2::numeric, 'a past matchday keeps its own');
select is(pg_temp.scale('t2377-coming', 'joker_captain'), 2.5, 'the next competition takes it');

-- Each bound, one step past it, and a value between two steps.
select lives_ok($$select admin_set_scale('{"joker_captain": 1.5, "joker_personal_best": 3,
  "joker_false_start": 25, "joker_home_advantage": 15}')$$, 'the bounds are allowed');
select throws_ok($$select admin_set_scale('{"joker_captain": 1}')$$, '22023', null, 'captain: too low');
select throws_ok($$select admin_set_scale('{"joker_captain": 3.5}')$$, '22023', null, 'captain: too high');
select throws_ok($$select admin_set_scale('{"joker_captain": 2.25}')$$, '22023', null, 'captain: between two steps');
select throws_ok($$select admin_set_scale('{"joker_personal_best": 1}')$$, '22023', null, 'personal best: too low');
select throws_ok($$select admin_set_scale('{"joker_personal_best": 3.5}')$$, '22023', null, 'personal best: too high');
select throws_ok($$select admin_set_scale('{"joker_false_start": 20}')$$, '22023', null, 'false start: too low');
select throws_ok($$select admin_set_scale('{"joker_false_start": 80}')$$, '22023', null, 'false start: too high');
select throws_ok($$select admin_set_scale('{"joker_false_start": 52}')$$, '22023', null, 'false start: between two steps');
select throws_ok($$select admin_set_scale('{"joker_home_advantage": 0}')$$, '22023', null, 'home advantage: too low');
select throws_ok($$select admin_set_scale('{"joker_home_advantage": 16}')$$, '22023', null, 'home advantage: too high');
select throws_ok($$select admin_set_scale('{"joker_home_advantage": 5.5}')$$, '22023', null, 'home advantage: between two steps');
select throws_ok($$select admin_set_scale('{"joker_scout": 2}')$$, 'FT007', null, 'the scout has no value');

reset role;
select results_eq(
  $$select before, after, reversible from admin_actions
    where action = 'set_rule' and admin_id = 'c2377000-0000-0000-0000-000000000001'
      and after ? 'joker_personal_best'$$,
  $$values ('{"joker_captain": 2.5, "joker_personal_best": 2, "joker_false_start": 50,
              "joker_home_advantage": 5}'::jsonb,
            '{"joker_captain": 1.5, "joker_personal_best": 3, "joker_false_start": 25,
              "joker_home_advantage": 15}'::jsonb, true)$$,
  'the history keeps the values before and after');

set local role authenticated;
select pg_temp.act_as('c2377000-0000-0000-0000-000000000002');
select throws_ok($$select admin_set_scale('{"joker_captain": 3}')$$, '42501', null, 'a player sets nothing');
update scoring_rules set value = 3 where key = 'joker_captain';
select is((select value from scoring_rules where key = 'joker_captain'), 1.5,
  'nor by writing the table directly');

set local role anon;
select throws_ok($$select admin_set_scale('{"joker_captain": 3}')$$, '42501', null, 'a visitor sets nothing');
select is((select value from scoring_rules where key = 'joker_captain'), 1.5, 'a visitor reads the current value');
select is(pg_temp.scale('t2377-over', 'joker_captain'), 2::numeric, 'and the one of a competition');

select * from finish();
rollback;
