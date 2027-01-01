-- #2921: the program PDF gives the PB and SB of its athletes: the import left them out, so an athlete
-- it created had no mark, hence no suggested odds.
--
-- - An entry of admin_import_program may hold « marks » ([{kind, mark}]), written on the file of the
--   athlete for the discipline of the final, source « start_list ». The app sends them for an athlete
--   it creates, and for a known one once the admin said yes.
-- - A mark on file is replaced by a better one only, whatever is sent; an SB of a past year by any.
-- - « Tout annuler » gives the files back, unless the record changed since.
alter table athlete_records drop constraint athlete_records_source_check;
alter table athlete_records add constraint athlete_records_source_check
  check (source in ('admin', 'results', 'wikidata', 'world_athletics', 'start_list'));

-- Writes one mark; returns what its undo needs, null when the mark on file stays.
create function private.save_start_list_mark(p_athlete uuid, p_discipline text, p_mark jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := p_mark ->> 'kind';
  v_mark text := p_mark ->> 'mark';
  v_value numeric := parse_mark(v_mark);
  v_before athlete_records%rowtype;
  v_undo jsonb;
begin
  if v_kind is null or v_kind not in ('pr', 'sb') or v_value is null or char_length(v_mark) > 20
     or not exists (select 1 from disciplines d
                    where d.name = p_discipline and v_value between d.mark_min and d.mark_max) then
    raise exception 'invalid mark' using errcode = '22023';
  end if;
  select * into v_before from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = v_kind
    and r.surface = 'outdoor'
  for update;
  if found and not is_better_mark(p_discipline, v_before.mark_value, v_value)
     and (v_kind = 'sb' and extract(year from v_before.record_date)
            < extract(year from now() at time zone 'Europe/Paris')) is not true then
    return null;
  end if;
  v_undo := jsonb_build_object(
    'athlete', p_athlete, 'discipline', p_discipline, 'kind', v_kind, 'mark', v_mark,
    'record', case when v_before.athlete_id is not null then private.kept_record(v_before) end,
    'events', private.marks_by_event(p_athlete, p_discipline));
  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, source)
  values (p_athlete, p_discipline, v_kind, v_mark, v_value, 'start_list')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, source = excluded.source,
        record_date = null, meeting_name = null, result_event_id = null, before_results = null,
        before_read = null;
  -- A source that said the same no longer disagrees.
  delete from athlete_record_gaps g
  where g.athlete_id = p_athlete and g.discipline = p_discipline and g.kind = v_kind
    and g.surface = 'outdoor' and (g.settled = 'taken' or g.mark_value = v_value);
  return v_undo;
end $$;
revoke execute on function private.save_start_list_mark(uuid, text, jsonb)
  from public, anon, authenticated;

-- The rest of these two functions is their definition in force.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['admin_import_program(text,jsonb,jsonb)',
          'v_withdrawn_at timestamptz;',
          'v_withdrawn_at timestamptz;
  v_mark jsonb;
  v_marks jsonb := ''[]'';'],
    array['admin_import_program(text,jsonb,jsonb)',
          '''event'', v_event, ''athlete'', v_athlete, ''withdrawn_at'', v_withdrawn_at)));
        end if;
      end if;',
          '''event'', v_event, ''athlete'', v_athlete, ''withdrawn_at'', v_withdrawn_at)));
        end if;
      end if;
      for v_mark in select * from jsonb_array_elements(coalesce(en -> ''marks'', ''[]'')) loop
        v_mark := private.save_start_list_mark(v_athlete, ev ->> ''discipline'', v_mark);
        if v_mark is not null then
          v_marks := v_marks || jsonb_build_array(v_mark);
        end if;
      end loop;'],
    array['admin_import_program(text,jsonb,jsonb)',
          '''moved'', v_moved,',
          '''moved'', v_moved,
      ''marks'', v_marks,'],
    array['private.undo_program_import(admin_actions)',
          'fk record;',
          'fk record;
  v_mark jsonb;'],
    array['private.undo_program_import(admin_actions)',
          '-- The athletes it created, used nowhere else',
          '-- The files go back to the marks they had, unless the record changed since.
  for v_mark in select * from jsonb_array_elements(coalesce(v.payload -> ''marks'', ''[]'')) loop
    perform 1 from athlete_records r
    where r.athlete_id = (v_mark ->> ''athlete'')::uuid and r.discipline = v_mark ->> ''discipline''
      and r.kind = v_mark ->> ''kind'' and r.surface = ''outdoor'' and r.source = ''start_list''
      and r.mark = v_mark ->> ''mark''
    for update;
    if found then
      perform private.put_record_back((v_mark ->> ''athlete'')::uuid, v_mark ->> ''discipline'',
        v_mark ->> ''kind'', ''outdoor'', v_mark);
    end if;
  end loop;

  -- The athletes it created, used nowhere else']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %: %', v_change[1], v_change[2];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
