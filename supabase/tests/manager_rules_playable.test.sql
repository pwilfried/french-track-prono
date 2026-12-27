-- pgTAP: an admin cannot save general Manager rules that cannot be played, even by calling the
-- database (#2225, break check of v0.62): no lineup, a quota nobody can fill, a minimum team
-- outside the quotas, a count too large for the game (#2236), a round duration out of the choices
-- (#2509). Same rules as isPlayableManagerRules (src/domain/manager-rules.ts).
-- Rolled back at the end.
begin;
select plan(25);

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

-- 4. Counts too large for the game (#2236): refused with 22023, never 22003.
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}', '10000000000'), '{}')$$,
  '22023', null, 'a quota of ten billion athletes of each sex is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}',
      ('1' || repeat('0', 400))::jsonb), '{}')$$,
  '22023', null, 'a quota above what JavaScript can hold is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{quotas,0,maxPerSex}', '501'), '{}')$$,
  '22023', null, 'a quota above 500 athletes of each sex is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{minTeamSize}', '10000000000'), '{}')$$,
  '22023', null, 'a minimum team too large for an int is refused as invalid');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{lineup,perFamily}', '10000000000'), '{}')$$,
  '22023', null, 'places per family too large for an int are refused as invalid');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{lineup,bench}', '10000000000'), '{}')$$,
  '22023', null, 'a bench too large for an int is refused as invalid');

-- 5. The family count is a number, as in the domain.
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{lineup,families}', '"3"'), '{}')$$,
  '22023', null, 'a family count written as text is refused');

-- 6. The bidding rounds last 6, 12, 24, 48 or 72 hours, the first one apart (#2509).
select is((select rules -> 'rounds' ->> 'longRounds' from manager_rules), '1',
  'only the first round has its own duration');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{rounds,firstHours}', '240'), '{}')$$,
  '22023', null, 'a first round of 240 hours is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{rounds,nextHours}', '36'), '{}')$$,
  '22023', null, 'next rounds of 36 hours are refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{rounds,firstHours}', '"24"'), '{}')$$,
  '22023', null, 'a duration written as text is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from manager_rules), '{rounds,longRounds}', '2'), '{}')$$,
  '22023', null, 'two first rounds are refused');
select throws_ok($$select admin_set_manager_rules((select rules from manager_rules) - 'rounds', '{}')$$,
  '22023', null, 'rules without rounds are refused');
select lives_ok($$select admin_set_manager_rules(jsonb_set((select rules from manager_rules),
    '{rounds}', '{"firstHours": 72, "longRounds": 1, "nextHours": 6}'), '{}')$$,
  'a first round of 72 hours, then 6 hours, is accepted');

-- The default rules stay playable, and nothing refused was saved.
select lives_ok($$select admin_set_manager_rules((select rules from manager_rules), '{}')$$,
  'the default rules are still accepted');
reset role;
select is((select rules ? 'lineup' from manager_rules), true, 'the saved rules keep their lineup');

select * from finish();
rollback;
