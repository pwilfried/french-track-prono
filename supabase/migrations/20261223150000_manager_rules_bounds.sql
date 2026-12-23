-- The database refuses general Manager rules with counts too large for the game, as the domain
-- does (#2236, break check of v0.62.1): every count of athletes (quotas, minimum team, bench) is at
-- most 500 (MAX_RULE_COUNT, src/domain/manager-rules.ts), so every accepted number fits the `int`
-- the mercato reads it as. A number too large is refused with 22023, not 22003, and the family
-- count must be written as a number.

-- As in 20261223080000_manager_three_families, but bounded before any cast to `int` (#2236).
create or replace function private.manager_playable_lineup(p_rules jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v_lineup jsonb := p_rules -> 'lineup';
  v_count text := coalesce(v_lineup ->> 'families', '4');
  v_families text[];
  v_per int;
  v_max int;
  v_bench int;
  v_size int;
begin
  if jsonb_typeof(v_lineup) is distinct from 'object' or v_count not in ('3', '4')
     or (v_lineup ? 'families' and jsonb_typeof(v_lineup -> 'families') is distinct from 'number')
     or jsonb_typeof(v_lineup -> 'perFamily') is distinct from 'number'
     or jsonb_typeof(v_lineup -> 'max') is distinct from 'number'
     or jsonb_typeof(v_lineup -> 'bench') is distinct from 'number'
     or jsonb_typeof(p_rules -> 'minTeamSize') is distinct from 'number'
     or jsonb_typeof(p_rules -> 'quotas') is distinct from 'array' then
    return false;
  end if;
  -- MAX_RULE_COUNT: far above what any count of the lineup may be.
  if abs((v_lineup ->> 'perFamily')::numeric) > 500 or abs((v_lineup ->> 'max')::numeric) > 500
     or abs((v_lineup ->> 'bench')::numeric) > 500
     or abs((p_rules ->> 'minTeamSize')::numeric) > 500 then
    return false;
  end if;
  v_families := case v_count when '3' then array['sprint', 'distance', 'field']
                             else array['sprint', 'distance', 'jumps', 'throws'] end;
  v_per := (v_lineup ->> 'perFamily')::numeric;
  v_max := (v_lineup ->> 'max')::numeric;
  v_bench := (v_lineup ->> 'bench')::numeric;
  v_size := (p_rules ->> 'minTeamSize')::numeric;
  return v_per between 1 and 3
     and (v_lineup ->> 'perFamily')::numeric = v_per
     and (v_lineup ->> 'max')::numeric = v_max
     and (v_lineup ->> 'bench')::numeric = v_bench
     and v_max = v_per * cardinality(v_families)
     and v_bench >= 0
     and v_max + v_bench <= v_size
     and jsonb_array_length(p_rules -> 'quotas') = cardinality(v_families)
     and (select count(distinct q ->> 'family')
          from jsonb_array_elements(p_rules -> 'quotas') q
          where q ->> 'family' = any (v_families)) = cardinality(v_families)
     and not exists (
       select 1 from jsonb_array_elements(p_rules -> 'quotas') q
       where jsonb_typeof(q -> 'min') is distinct from 'number'
          or jsonb_typeof(q -> 'minPerSex') is distinct from 'number'
          or greatest((q ->> 'min')::numeric, 2 * (q ->> 'minPerSex')::numeric) < v_per);
end $$;
revoke execute on function private.manager_playable_lineup(jsonb) from public, anon, authenticated;

-- As in 20261223110000_manager_playable_rules, with every count at most 500 (#2236).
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
