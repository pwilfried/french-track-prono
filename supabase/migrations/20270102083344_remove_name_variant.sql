-- #3344: a spelling kept for an athlete (athlete_name_variants, #1914, #2924).
--
-- - Linked to the wrong athlete, it can be taken away: the next import asks about the name again.
-- - A merge gives the spellings of the duplicate to the athlete kept: they went with the duplicate.

-- Removes one spelling of one athlete; already gone, nothing changes.
create function admin_remove_athlete_name_variant(p_athlete uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can remove a name variant' using errcode = '42501';
  end if;
  delete from athlete_name_variants where athlete_id = p_athlete and name = p_name;
  if found then
    perform private.log_admin_action('edit_athlete', null,
      jsonb_build_object('athlete', p_athlete, 'removed_variant', p_name));
  end if;
end $$;
revoke execute on function admin_remove_athlete_name_variant(uuid, text) from public, anon;
grant execute on function admin_remove_athlete_name_variant(uuid, text) to authenticated;

-- The rest of private.merge_athlete is its definition in force.
do $$
declare
  v_def text := pg_get_functiondef('private.merge_athlete(uuid,uuid)'::regprocedure);
  v_from constant text := '  delete from athletes where id = p_from;';
begin
  if (length(v_def) - length(replace(v_def, v_from, ''))) / length(v_from) <> 1 then
    raise exception 'passage not found once in private.merge_athlete';
  end if;
  execute replace(v_def, v_from,
    '  -- The other spellings, but the name the athlete kept already has (#3344).
  insert into athlete_name_variants (athlete_id, name)
  select p_into, n.name from athlete_name_variants n
  where n.athlete_id = p_from and n.name <> v_into.name
  on conflict do nothing;

' || v_from);
end $$;
