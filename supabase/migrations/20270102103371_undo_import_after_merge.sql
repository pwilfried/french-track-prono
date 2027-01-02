-- #3371: « Tout annuler » of a program names the athletes as they were at the import. One merged
-- into another since kept, on the other file, the spelling and the marks the import had given.
--
-- - A merge now logs what it gave to the athlete kept (« moved »): the spellings and the records
--   they did not have.
-- - The undo of a program follows these merges, and leaves what the athlete kept already had.

-- A spelling or a mark logged by an import, with the athlete who has it now; null when nobody has it
-- from this import: the athlete is deleted, or the one kept had their own.
create function private.after_merges(p_item jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_item jsonb := p_item;
  v_merge jsonb;
  v_record jsonb;
begin
  while not exists (select 1 from athletes where id = (v_item ->> 'athlete')::uuid) loop
    select a.payload into v_merge from admin_actions a
    where a.action = 'edit_athlete' and a.payload ->> 'action' = 'merge'
      and a.payload ->> 'athlete' = v_item ->> 'athlete';
    if not found then
      return null;
    end if;
    if v_item ? 'kind' then
      select r into v_record from jsonb_array_elements(v_merge #> '{moved,records}') r
      where r ->> 'discipline' = v_item ->> 'discipline' and r ->> 'kind' = v_item ->> 'kind'
        and r ->> 'surface' = coalesce(v_item ->> 'surface', 'outdoor');
      if not found then
        return null;
      end if;
      -- The results the athlete kept had before the merge are not results since the import.
      v_item := private.before_knowing(v_item, v_record -> 'events');
    elsif not coalesce(v_merge #> '{moved,variants}' ? (v_item ->> 'name'), false) then
      return null;
    end if;
    v_item := v_item || jsonb_build_object('athlete', v_merge -> 'into');
  end loop;
  return v_item;
end $$;
revoke execute on function private.after_merges(jsonb) from public, anon, authenticated;

-- The rest of these functions is their definition in force.
do $$
declare
  v_changes constant text[] := array[
    array['private.merge_athlete(uuid,uuid)',
          '  v_lost jsonb;',
          '  v_lost jsonb;
  v_moved_records jsonb;
  v_moved_variants jsonb;'],
    array['private.merge_athlete(uuid,uuid)',
          '  insert into athlete_records (athlete_id,',
          '  with moved as (
  insert into athlete_records (athlete_id,'],
    array['private.merge_athlete(uuid,uuid)',
          '    where not athlete_records.verified and excluded.verified;',
          '    where not athlete_records.verified and excluded.verified
  returning discipline, kind, surface)
  select coalesce(jsonb_agg(jsonb_build_object(
           ''discipline'', m.discipline, ''kind'', m.kind, ''surface'', m.surface,
           ''events'', private.marks_by_event(p_into, m.discipline))), ''[]'')
    into v_moved_records from moved m;'],
    array['private.merge_athlete(uuid,uuid)',
          '  insert into athlete_name_variants (athlete_id, name)
  select p_into, n.name from athlete_name_variants n
  where n.athlete_id = p_from and n.name <> v_into.name
  on conflict do nothing;',
          '  with moved as (
  insert into athlete_name_variants (athlete_id, name)
  select p_into, n.name from athlete_name_variants n
  where n.athlete_id = p_from and n.name <> v_into.name
  on conflict do nothing
  returning name)
  select coalesce(jsonb_agg(m.name), ''[]'') into v_moved_variants from moved m;'],
    array['private.merge_athlete(uuid,uuid)',
          '''lost'', v_lost)',
          '''lost'', v_lost,
                       -- What « Tout annuler » of a program import follows (#3371).
                       ''moved'', jsonb_build_object(''records'', v_moved_records,
                                                   ''variants'', v_moved_variants))'],
    array['private.undo_program_import(admin_actions)',
          '  for v_mark in select * from jsonb_array_elements(coalesce(v.payload -> ''marks'', ''[]'')) loop',
          '  for v_mark in select private.after_merges(m)
                from jsonb_array_elements(coalesce(v.payload -> ''marks'', ''[]'')) m loop'],
    array['private.undo_program_import(admin_actions)',
          '  using jsonb_array_elements(coalesce(v.payload -> ''variants'', ''[]'')) x
',
          '  using (select private.after_merges(k) as x
         from jsonb_array_elements(coalesce(v.payload -> ''variants'', ''[]'')) k) kept
']];
  v_change text[];
  v_function text;
  v_def text;
begin
  foreach v_function in array array['private.merge_athlete(uuid,uuid)',
                                    'private.undo_program_import(admin_actions)'] loop
    v_def := pg_get_functiondef(v_function::regprocedure);
    foreach v_change slice 1 in array v_changes loop
      continue when v_change[1] <> v_function;
      if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
        raise exception 'passage not found once in %: %', v_function, v_change[2];
      end if;
      v_def := replace(v_def, v_change[2], v_change[3]);
    end loop;
    execute v_def;
  end loop;
end $$;
