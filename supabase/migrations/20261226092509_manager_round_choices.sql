-- French Track Manager (#2509): the general rules set two round durations, the first round and the
-- next ones, each 6, 12, 24, 48 or 72 hours, the choices of a creator (set_manager_mercato). A
-- typo (240 for 24) would give rounds of 10 days to every new league.

-- The general rules only: a league already created keeps its rounds. A duration out of the choices
-- becomes 24 hours, else no block of the rules could be saved any more.
update manager_rules
set rules = jsonb_set(rules, '{rounds}', jsonb_build_object(
  'firstHours', case when (rules #>> '{rounds,firstHours}') in ('6', '12', '24', '48', '72')
                     then rules #> '{rounds,firstHours}' else '24' end,
  'longRounds', 1,
  'nextHours', case when (rules #>> '{rounds,nextHours}') in ('6', '12', '24', '48', '72')
                    then rules #> '{rounds,nextHours}' else '24' end));

-- As in 20261223150000_manager_rules_bounds, with the rounds (#2509): isPlayableManagerRules,
-- src/domain/manager-rules.ts.
create or replace function private.manager_playable_rules(p_rules jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v_size numeric;
  v_least numeric;
  v_most numeric;
begin
  -- Also checks that the lineup exists, minTeamSize is a number at most 500 and quotas an array
  -- of objects with a numeric min and minPerSex.
  if not coalesce(private.manager_playable_lineup(p_rules), false) then
    return false;
  end if;
  -- Compared as JSON text: '"24"' and '24.0' are refused, the rounds are read as int.
  if not coalesce(
       (p_rules #> '{rounds,firstHours}')::text in ('6', '12', '24', '48', '72')
       and (p_rules #> '{rounds,nextHours}')::text in ('6', '12', '24', '48', '72')
       and (p_rules #> '{rounds,longRounds}')::text = '1', false) then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(p_rules -> 'quotas') q
             where jsonb_typeof(q -> 'maxPerSex') is distinct from 'number') then
    return false;
  end if;
  if exists (
    select 1
    from jsonb_array_elements(p_rules -> 'quotas') q,
         lateral (select (q ->> 'min')::numeric as lo, (q ->> 'minPerSex')::numeric as lo_sex,
                         (q ->> 'maxPerSex')::numeric as hi_sex) n
    where n.lo < 0 or n.lo_sex < 0 or n.hi_sex <= 0
       or n.lo > 500 or n.lo_sex > 500 or n.hi_sex > 500
       or n.lo <> trunc(n.lo) or n.lo_sex <> trunc(n.lo_sex) or n.hi_sex <> trunc(n.hi_sex)
       or n.lo_sex > n.hi_sex or n.lo > 2 * n.hi_sex) then
    return false;
  end if;
  v_size := (p_rules ->> 'minTeamSize')::numeric;
  select sum(greatest((q ->> 'min')::numeric, 2 * (q ->> 'minPerSex')::numeric)),
         sum(2 * (q ->> 'maxPerSex')::numeric)
    into v_least, v_most
  from jsonb_array_elements(p_rules -> 'quotas') q;
  return v_size > 0 and v_size = trunc(v_size) and v_least <= v_size and v_size <= v_most;
end $$;
revoke execute on function private.manager_playable_rules(jsonb) from public, anon, authenticated;
