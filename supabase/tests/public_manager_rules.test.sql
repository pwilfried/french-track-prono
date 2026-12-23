-- pgTAP: a visitor reads the general Manager rules a league starts from, and only those (#2105).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(6);

set local role anon;
select lives_ok($$select public.public_manager_rules()$$, 'a visitor can read the general rules');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.public_manager_rules()) k),
  array['bonuses', 'budget', 'lineup', 'minTeamSize', 'quotas', 'tablesDivisor'],
  'it holds the rules of a league and nothing else (no pricing, rounds or competitions)'
);
select ok(public.public_manager_rules() -> 'budget' is not null, 'the budget is there');
select is((select count(*) from manager_rules), 0::bigint,
  'the table itself stays closed to a visitor');

reset role;
set local role authenticated;
select ok(public.public_manager_rules() -> 'lineup' is not null, 'a player reads them too');
select is(
  public.public_manager_rules(),
  (select jsonb_build_object('budget', rules -> 'budget', 'minTeamSize', rules -> 'minTeamSize',
     'quotas', rules -> 'quotas', 'lineup', rules -> 'lineup',
     'tablesDivisor', rules -> 'tablesDivisor', 'bonuses', rules -> 'bonuses')
   from manager_rules),
  'it is the current rules'
);
reset role;

select * from finish();
rollback;
