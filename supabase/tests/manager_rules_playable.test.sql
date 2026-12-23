-- pgTAP: an admin cannot save general Manager rules that cannot be played, even by calling the
-- database (#2225, break check of v0.62): no lineup, a quota nobody can fill, a minimum team
-- outside the quotas. Same rules as isPlayableManagerRules (src/domain/manager-rules.ts).
-- Rolled back at the end.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('22250000-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('22250000-0000-0000-0000-000000000001', 'Admin2225', now());
update profiles set is_admin = true where id = '22250000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"22250000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- 1. No lineup: the check of the lineup always runs.
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules) - 'lineup', '{}')$$,
  '22023', null, 'rules without a lineup are refused');

-- 2. A quota nobody can fill.
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}', '0'), '{}')$$,
  '22023', null, 'a quota of no athlete of each sex is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}', '-1'), '{}')$$,
  '22023', null, 'a negative quota is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0}',
      '{"family": "sprint", "min": 4, "minPerSex": 3, "maxPerSex": 2}'), '{}')$$,
  '22023', null, 'a minimum of each sex above its maximum is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,min}', '11'), '{}')$$,
  '22023', null, 'a family minimum above twice its maximum of each sex is refused');
select throws_ok($$select admin_set_manager_rules(
    (select rules from manager_rules) #- '{quotas,0,maxPerSex}', '{}')$$,
  '22023', null, 'a quota without a maximum of each sex is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}', '4.5'), '{}')$$,
  '22023', null, 'a quota that is not a whole number is refused');

-- 3. A minimum team outside the quotas.
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || jsonb_build_object('minTeamSize', 1 + (select sum(2 * (q ->> 'maxPerSex')::int)
         from manager_rules, jsonb_array_elements(rules -> 'quotas') q)), '{}')$$,
  '22023', null, 'a minimum team above what the quotas hold is refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || jsonb_build_object('quotas', (select jsonb_agg(q || '{"min": 6}')
         from manager_rules, jsonb_array_elements(rules -> 'quotas') q)), '{}')$$,
  '22023', null, 'family minimums above the minimum team are refused');

-- The default rules stay playable, and nothing refused was saved.
select lives_ok($$select admin_set_manager_rules((select rules from manager_rules), '{}')$$,
  'the default rules are still accepted');
reset role;
select is((select rules ? 'lineup' from manager_rules), true, 'the saved rules keep their lineup');

select * from finish();
rollback;
