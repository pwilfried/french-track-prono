-- pgTAP: the admin of French Track Prono sets the Manager rules (#418); a player cannot.
-- Rolled back at the end.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('ababab00-0000-0000-0000-000000000001', 'admin@example.test'),
  ('ababab00-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('ababab00-0000-0000-0000-000000000001', 'Admin', now()),
  ('ababab00-0000-0000-0000-000000000002', 'Joueur', now());
update profiles set is_admin = true where id = 'ababab00-0000-0000-0000-000000000001';
insert into competitions (slug, name, starts_on, ends_on)
values ('manager-meeting', 'Meeting Manager', '2027-06-01', '2027-06-01');

select is((select (rules ->> 'budget')::int from manager_rules), 500, 'the rules start with a budget of 500 (#2099)');
select is((select array_agg(q ->> 'family' order by n) from manager_rules,
            jsonb_array_elements(rules -> 'quotas') with ordinality q(q, n)),
          array['sprint', 'distance', 'field'],
          'the team has a quota for each of the three families (#2099)');
select is((select rules -> 'lineup' from manager_rules),
          '{"max": 6, "perFamily": 2, "bench": 4, "families": 3}'::jsonb,
          'the stadium holds two places per family and the bench four substitutes');
select is((select (rules ->> 'tablesDivisor')::int from manager_rules), 10,
          'the table points are divided by 10');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ababab00-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from manager_rules), 1, 'a player reads the rules');
select throws_ok($$select admin_set_manager_rules('{"budget": 999}', '{}')$$, '42501', null,
  'a player cannot set the rules');
select throws_ok($$update manager_rules set rules = '{"budget": 999}'$$, '42501', null,
  'a player cannot write the table');

select set_config('request.jwt.claims',
  '{"sub":"ababab00-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 150}', '{manager-meeting}')$$,
  'an admin sets the rules and the eligible competitions');
select is((select (rules ->> 'budget')::int from manager_rules), 150, 'the new budget is kept');
select is((select count(*)::int from manager_competitions), 1, 'the competition is eligible');
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 0}', '{}')$$, '22023', null,
  'rules without a positive budget are refused');
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules), '{no-such-meeting}')$$, 'P0002', null,
  'an unknown competition is refused');

-- The admin without the second factor (#1296): an e-mail code only (aal1), or a token without
-- aal, cannot set the rules, and the rules are left as they were.
select set_config('request.jwt.claims',
  '{"sub":"ababab00-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 999}', '{}')$$, '42501', null,
  'an admin in aal1 cannot set the rules');
select set_config('request.jwt.claims',
  '{"sub":"ababab00-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) || '{"budget": 999}', '{}')$$, '42501', null,
  'an admin whose token has no aal cannot set the rules');

select * from finish();
rollback;
