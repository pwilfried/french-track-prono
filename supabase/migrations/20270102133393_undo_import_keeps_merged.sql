-- #3393: undoing an import deleted an athlete it had created even when someone known before the
-- import had been merged into them since: neither of the two files was left.

-- Those of these athletes, all created by one import, into whom a merge has since put an athlete who
-- is not one of them, directly or through another merge.
create function private.holding_others(p_athletes uuid[]) returns uuid[]
language sql stable security definer set search_path = public as $$
  with recursive merged (kept, athlete) as (
    select a, a from unnest(p_athletes) a
    union
    select m.kept, (l.payload ->> 'athlete')::uuid
    from merged m
    join admin_actions l on l.action = 'edit_athlete' and l.payload ->> 'action' = 'merge'
      and l.payload ->> 'into' = m.athlete::text
  )
  select coalesce(array_agg(distinct kept), '{}') from merged where athlete <> all (p_athletes)
$$;
revoke execute on function private.holding_others(uuid[]) from public, anon, authenticated;

-- The rest of these functions is their definition in force.
do $$
declare
  v_changes constant text[] := array[
    array['private.undo_program_import(admin_actions)',
          '    delete from athletes where id = any (v_athletes) and id <> all (v_keep);',
          '    -- Nor does one who is now also someone the import had not created (#3393).
    v_keep := v_keep || private.holding_others(v_athletes);
    delete from athletes where id = any (v_athletes) and id <> all (v_keep);'],
    array['private.undo_meeting_import(admin_actions)',
          '  delete from athletes where id = any(v_ids);',
          '  -- One of them is now also someone the import had not created (#3393).
  if cardinality(private.holding_others(v_ids)) > 0 then
    raise exception ''changed since'' using errcode = ''FT070'';
  end if;
  delete from athletes where id = any(v_ids);']
  ];
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array v_changes loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %: %', v_change[1], v_change[2];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
