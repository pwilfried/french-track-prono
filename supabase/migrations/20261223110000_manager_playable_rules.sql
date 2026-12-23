-- The database refuses general Manager rules that cannot be played, as the back-office form does
-- (#2225, break check of v0.62): rules without a lineup, a quota nobody can fill, a minimum team
-- outside the quotas. Every league copies the general rules for its whole season.

-- Whether rules can be played (isPlayableManagerRules, src/domain/manager-rules.ts): the lineup
-- can be played (private.manager_playable_lineup: 3 or 4 families, 1 to 3 places each, one quota
-- per family covering its places, starters and bench within the minimum team); each quota holds
-- whole numbers, `min` and `minPerSex` zero or more, `maxPerSex` above zero, `minPerSex` at most
-- `maxPerSex`, `min` at most 2 × `maxPerSex`; the minimum team is a whole number between the sum
-- of the family minimums (the greater of `min` and 2 × `minPerSex`) and the sum of 2 × `maxPerSex`.
create function private.manager_playable_rules(p_rules jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v_size numeric;
  v_least numeric;
  v_most numeric;
begin
  -- Also checks that the lineup exists, minTeamSize is a number and quotas an array of
  -- objects with a numeric min and minPerSex.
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

-- As in 20261223080000_manager_three_families, but the whole check always runs (#2225).
create or replace function admin_set_manager_rules(p_rules jsonb, p_competition_slugs text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_wanted int := coalesce((select count(distinct s) from unnest(p_competition_slugs) s), 0);
  v_before jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin sets the Manager rules' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object'
     or jsonb_typeof(p_rules -> 'budget') is distinct from 'number'
     or (p_rules ->> 'budget')::numeric <= 0
     or not private.manager_playable_rules(p_rules) then
    raise exception 'invalid Manager rules' using errcode = '22023';
  end if;
  if (select count(*) from competitions where slug = any(p_competition_slugs)) <> v_wanted then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  select jsonb_build_object('rules', r.rules, 'competitions',
           coalesce((select jsonb_agg(c.slug order by c.slug) from manager_competitions mc
                     join competitions c on c.id = mc.competition_id), '[]'))
    into v_before
  from manager_rules r where r.id;
  update manager_rules set rules = p_rules, updated_at = now() where id;
  delete from manager_competitions where true;
  insert into manager_competitions (competition_id)
  select id from competitions where slug = any(p_competition_slugs);
  perform private.log_admin_change('set_manager_rules', null,
    jsonb_build_object('rules', p_rules, 'competitions', to_jsonb(p_competition_slugs)),
    v_before,
    jsonb_build_object('rules', p_rules, 'competitions',
      coalesce((select jsonb_agg(distinct s order by s) from unnest(p_competition_slugs) s), '[]')),
    false);
end $$;
