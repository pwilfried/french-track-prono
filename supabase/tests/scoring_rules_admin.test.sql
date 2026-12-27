-- pgTAP: the admin adjusts the scale (#262), several values in one save that is undone whole (#1310);
-- a player cannot. Rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('cececece-0000-0000-0000-000000000001', 'admin@example.test'),
  ('cececece-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cececece-0000-0000-0000-000000000001', 'Admin', now()),
  ('cececece-0000-0000-0000-000000000002', 'Joueur', now());
update profiles set is_admin = true where id = 'cececece-0000-0000-0000-000000000001';

select is((select value from scoring_rules where key = 'mark_exact'), 5::numeric,
  'a mark within the tolerance is worth 5 points by default');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cececece-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_set_scoring_rule('odds_exact', 4)$$, 'an admin changes a value');
select is((select value from scoring_rules where key = 'odds_exact'), 4::numeric, 'the new value is kept');
select throws_ok($$select admin_set_scoring_rule('odds_exact', -1)$$, '22023', null, 'a value is not negative');
select lives_ok($$select admin_set_scoring_rule('perfect_podium', 0)$$, '0 switches a bonus off');
select throws_ok($$select admin_set_scoring_rule('no_such_rule', 2)$$, 'FT007', null, 'an unknown rule is refused');

-- One save (#1310). The scale it starts from: exact_slot 3, flair_bonus 2.
reset role;
update scoring_rules set value = 3 where key = 'exact_slot';
update scoring_rules set value = 2 where key = 'flair_bonus';
create temp table saves (name text primary key, id uuid);
grant all on saves to authenticated;
create function pg_temp.scale(p_key text) returns numeric language sql as
  $$select value from scoring_rules where key = p_key$$;
grant execute on function pg_temp.scale(text) to authenticated;
set local role authenticated;

select throws_ok($$select admin_set_scale('{}')$$, '22023', null, 'a save needs a value');
select throws_ok($$select admin_set_scale('[4]')$$, '22023', null, 'a save is an object of values');
select throws_ok($$select admin_set_scale('{"exact_slot": "4"}')$$, '22023', null, 'a saved value is a number');
select throws_ok($$select admin_set_scale('{"exact_slot": 4, "no_such_rule": 1}')$$, 'FT007', null,
  'an unknown rule refuses the whole save');
select throws_ok($$select admin_set_scale('{"exact_slot": 4}', ' ')$$, '22023', null,
  'an announcement without a title refuses the whole save');
select is(pg_temp.scale('exact_slot'), 3::numeric, 'a refused save leaves nothing behind');

insert into saves select 'told', admin_set_scale('{"exact_slot": 4, "flair_bonus": 0}',
  'Barème pgTAP 1310', 'Bonne place 4 pts.');
select is(array[pg_temp.scale('exact_slot'), pg_temp.scale('flair_bonus')], array[4, 0]::numeric[],
  'one save changes every value');
select results_eq(
  $$select before, after, reversible from admin_actions where id = (select id from saves where name = 'told')$$,
  $$values ('{"exact_slot": 3, "flair_bonus": 2}'::jsonb, '{"exact_slot": 4, "flair_bonus": 0}'::jsonb, true)$$,
  'the history keeps one line with the values before and after');
select results_eq(
  $$select kind, link, notify from announcements where title = 'Barème pgTAP 1310'$$,
  $$values ('scale'::text, '/regles'::text, true)$$, 'the players are told');

select lives_ok($$select admin_undo_action((select id from saves where name = 'told'))$$,
  'the save is undone');
select is(array[pg_temp.scale('exact_slot'), pg_temp.scale('flair_bonus')], array[3, 2]::numeric[],
  'the undo puts every value back');
select is_empty($$select 1 from announcements where title = 'Barème pgTAP 1310'$$,
  'the undo takes the announcement away');
select throws_ok($$select admin_undo_action((select id from saves where name = 'told'))$$, 'FT069', null,
  'a save is undone once');

insert into saves select 'silent', admin_set_scale('{"exact_slot": 5, "flair_bonus": 1}');
select is_empty($$select 1 from admin_actions where id = (select id from saves where name = 'silent')
  and payload ? 'announcement'$$, 'without a title, nothing is announced');
select admin_set_scale('{"flair_bonus": 3}');
select throws_ok($$select admin_undo_action((select id from saves where name = 'silent'))$$, 'FT070', null,
  'a value changed since stops the undo');
select is(pg_temp.scale('exact_slot'), 5::numeric, 'a stopped undo puts no value back');

select set_config('request.jwt.claims',
  '{"sub":"cececece-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_scoring_rule('odds_exact', 9)$$, '42501', null, 'a player cannot change the scale');
select throws_ok($$select admin_set_scale('{"exact_slot": 9}')$$, '42501', null,
  'a player saves no scale');
select ok(not has_function_privilege('authenticated', 'private.undo_scale_change(admin_actions)', 'execute')
  and not has_function_privilege('anon', 'admin_set_scale(jsonb, text, text)', 'execute'),
  'the undo is not called directly, a visitor saves nothing');

select * from finish();
rollback;
