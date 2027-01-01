-- #2924: an athlete known by a usual first name (« Mondo Duplantis ») was created again by the
-- program PDF (« DUPLANTIS Armand »). The app now asks the admin; once they say « Oui, c'est lui »,
-- the spelling read is kept in athlete_name_variants (#1914), so the next import recognises it.
--
-- - An entry of admin_import_program or admin_import_start_list that names a known athlete may hold
--   « variant »: the spelling to keep.
-- - « Tout annuler » of a program removes the spellings that import added: linked by mistake, the
--   athlete is asked about again.

-- Keeps one spelling; true when it is new.
create function private.keep_name_variant(p_athlete uuid, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(trim(p_name), '\s+', ' ', 'g');
begin
  if v_name is null or char_length(v_name) not between 2 and 120 or v_name ~ '[<>[:cntrl:]]'
     or not exists (select 1 from athletes where id = p_athlete) then
    raise exception 'invalid variant' using errcode = '22023';
  end if;
  insert into athlete_name_variants (athlete_id, name) values (p_athlete, v_name)
  on conflict do nothing;
  return found;
end $$;
revoke execute on function private.keep_name_variant(uuid, text) from public, anon, authenticated;

-- The rest of these functions is their definition in force.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['admin_import_program(text,jsonb,jsonb)',
          'v_marks jsonb := ''[]'';',
          'v_marks jsonb := ''[]'';
  v_variants jsonb := ''[]'';'],
    array['admin_import_program(text,jsonb,jsonb)',
          '      v_withdrawn_at := (select w.withdrawn_at from entry_withdrawals w',
          '      if en ? ''variant'' and not en ? ''new''
         and private.keep_name_variant(v_athlete, en ->> ''variant'') then
        v_variants := v_variants || jsonb_build_array(jsonb_build_object(
          ''athlete'', v_athlete,
          ''name'', regexp_replace(trim(en ->> ''variant''), ''\s+'', '' '', ''g'')));
      end if;
      v_withdrawn_at := (select w.withdrawn_at from entry_withdrawals w'],
    array['admin_import_program(text,jsonb,jsonb)',
          '''marks'', v_marks,',
          '''marks'', v_marks,
      ''variants'', v_variants,'],
    array['private.undo_program_import(admin_actions)',
          '-- The athletes it created, used nowhere else',
          '-- The spellings it kept go: linked by mistake, the athlete is asked about again.
  delete from athlete_name_variants n
  using jsonb_array_elements(coalesce(v.payload -> ''variants'', ''[]'')) x
  where n.athlete_id = (x ->> ''athlete'')::uuid and n.name = x ->> ''name'';

  -- The athletes it created, used nowhere else'],
    array['admin_import_start_list(uuid,jsonb,jsonb,uuid[])',
          'perform set_start_list(p_event, v_entries, p_confirmed);',
          'perform private.keep_name_variant((e ->> ''athlete_id'')::uuid, e ->> ''variant'')
  from jsonb_array_elements(v_entries) e where e ? ''variant'';
  v_entries := (select coalesce(jsonb_agg(x.e - ''variant'' order by x.ord), ''[]'')
                from jsonb_array_elements(v_entries) with ordinality as x(e, ord));
  perform set_start_list(p_event, v_entries, p_confirmed);']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %: %', v_change[1], v_change[2];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
