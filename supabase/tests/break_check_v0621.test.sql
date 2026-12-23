-- pgTAP: break check of v0.62.1 (#2224). The attacks of a player, a stolen admin password or an
-- admin with a second factor on the fix of the milestone (#2225: the database refuses general
-- Manager rules that cannot be played), through direct API calls. Each one is repelled. The flaw
-- found (numbers too large for the game, #2236) is not replayed here. Rolled back.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('b0621000-0000-0000-0000-000000000001', 'player@example.test'),
  ('b0621000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b0621000-0000-0000-0000-000000000001', 'Joueur0621', now()),
  ('b0621000-0000-0000-0000-000000000002', 'Admin0621', now());
update profiles set is_admin = true where id = 'b0621000-0000-0000-0000-000000000002';

create temp table saved as select rules from manager_rules;
grant select on saved to authenticated;

-- Whether a call is refused, whatever the error.
create function pg_temp.refused(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end $$;
grant execute on function pg_temp.refused(text) to authenticated;

set local role authenticated;

-- 1. Who may call.
select set_config('request.jwt.claims',
  '{"sub":"b0621000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_set_manager_rules((select rules from saved), '{}')$$,
  '42501', null, 'a player cannot set the Manager rules');
select set_config('request.jwt.claims',
  '{"sub":"b0621000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_set_manager_rules((select rules from saved), '{}')$$,
  '42501', null, 'an admin without a second factor cannot set the Manager rules');
select set_config('request.jwt.claims',
  '{"sub":"b0621000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select private.manager_playable_rules((select rules from saved))$$,
  '42501', null, 'nobody calls the playability check directly');
select throws_ok($$update manager_rules set rules = rules - 'lineup'$$,
  '42501', null, 'an admin cannot skip the check by writing the rules directly');

-- 2. Rules that are not even an object.
select throws_ok($$select admin_set_manager_rules(null, '{}')$$,
  '22023', null, 'no rules at all are refused');
select throws_ok($$select admin_set_manager_rules('[]', '{}')$$,
  '22023', null, 'rules written as a list are refused');

-- 3. A lineup the stadium cannot hold.
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{lineup,families}', '5'), '{}')$$,
  '22023', null, 'five families are refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{lineup,families}', '3.5'), '{}')$$,
  '22023', null, 'a number of families that is not 3 or 4 is refused');
select throws_ok($$select admin_set_manager_rules(jsonb_set(jsonb_set((select rules from saved),
    '{lineup,perFamily}', '4'), '{lineup,max}', '12'), '{}')$$,
  '22023', null, 'four places for a family are refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{lineup,bench}', '2.5'), '{}')$$,
  '22023', null, 'half a substitute is refused');
select throws_ok($$select admin_set_manager_rules(jsonb_set((select rules from saved),
    '{lineup,bench}', to_jsonb((select (rules ->> 'minTeamSize')::int from saved))), '{}')$$,
  '22023', null, 'starters and bench above the minimum team are refused');

-- 4. Quotas that do not match the families.
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{quotas,1,family}', '"sprint"'), '{}')$$,
  '22023', null, 'two quotas for the same family are refused');
select throws_ok($$select admin_set_manager_rules(jsonb_set((select rules from saved),
    '{quotas}', (select rules -> 'quotas' from saved)
      || '[{"family": "jumps", "min": 1, "minPerSex": 0, "maxPerSex": 5}]'), '{}')$$,
  '22023', null, 'a quota for a family the lineup does not have is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{quotas,0}', '5'), '{}')$$,
  '22023', null, 'a quota that is not an object is refused');
select throws_ok($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{quotas,0,maxPerSex}', '"5"'), '{}')$$,
  '22023', null, 'a quota written as text is refused');
select throws_ok($$select admin_set_manager_rules(jsonb_set((select rules from saved),
    '{quotas,0,minPerSex}', '1.00000000000000000001'), '{}')$$,
  '22023', null, 'a quota a hair above a whole number is refused');

-- 5. A minimum team that is not a whole number, or too large for the database.
select throws_ok($$select admin_set_manager_rules(jsonb_set((select rules from saved),
    '{minTeamSize}', to_jsonb((select (rules ->> 'minTeamSize')::numeric + 0.5 from saved))), '{}')$$,
  '22023', null, 'half an athlete in the minimum team is refused');
select ok(pg_temp.refused($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{minTeamSize}', '10000000000'), '{}')$$),
  'a minimum team of ten billion athletes is refused');
select ok(pg_temp.refused($$select admin_set_manager_rules(
    jsonb_set((select rules from saved), '{lineup,perFamily}', '10000000000'), '{}')$$),
  'ten billion places for a family are refused');

-- Nothing refused was saved.
reset role;
select is((select rules from manager_rules), (select rules from saved),
  'the general rules are unchanged');

select * from finish();
rollback;
