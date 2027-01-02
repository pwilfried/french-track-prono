-- #3342: three defects of the marks a program PDF writes on the files of its athletes (#2921).
--
-- - They follow the venue of the competition, as the results do: an indoor championship wrote
--   outdoor records.
-- - An SB is dated, so that it ends with its year: the day the PDF was read, or the day of the final
--   when it is already past. The athlete page does not show this date.
-- - Wikidata and World Athletics replace a mark of a PDF only by one that is not worse (the same one
--   comes with its date and place).

drop function private.save_start_list_mark(uuid, text, jsonb);

-- Writes one mark; returns what its undo needs, null when the mark on file stays.
create function private.save_start_list_mark(p_athlete uuid, p_event uuid, p_mark jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := p_mark ->> 'kind';
  v_mark text := p_mark ->> 'mark';
  v_value numeric := parse_mark(v_mark);
  v_discipline text;
  v_surface text;
  v_day date;
  v_before athlete_records%rowtype;
  v_undo jsonb;
begin
  select e.discipline, c.venue,
         least((e.starts_at at time zone 'Europe/Paris')::date, private.paris_today())
    into v_discipline, v_surface, v_day
  from events e join competitions c on c.id = e.competition_id where e.id = p_event;
  if v_kind is null or v_kind not in ('pr', 'sb') or v_value is null or char_length(v_mark) > 20
     or not exists (select 1 from disciplines d
                    where d.name = v_discipline and v_value between d.mark_min and d.mark_max) then
    raise exception 'invalid mark' using errcode = '22023';
  end if;
  select * into v_before from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = v_discipline and r.kind = v_kind
    and r.surface = v_surface
  for update;
  if found then
    -- Two SBs of different years: the latest year wins, whatever the marks.
    if v_kind = 'sb' and extract(year from v_before.record_date) <> extract(year from v_day) then
      if v_before.record_date > v_day then
        return null;
      end if;
    elsif not is_better_mark(v_discipline, v_before.mark_value, v_value) then
      return null;
    end if;
  end if;
  v_undo := jsonb_build_object(
    'athlete', p_athlete, 'discipline', v_discipline, 'kind', v_kind, 'surface', v_surface,
    'mark', v_mark,
    'record', case when v_before.athlete_id is not null then private.kept_record(v_before) end,
    'events', private.marks_by_event(p_athlete, v_discipline));
  insert into athlete_records as r
    (athlete_id, discipline, kind, surface, mark, mark_value, record_date, source)
  values (p_athlete, v_discipline, v_kind, v_surface, v_mark, v_value,
          case when v_kind = 'sb' then v_day end, 'start_list')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, source = excluded.source,
        record_date = excluded.record_date, meeting_name = null, result_event_id = null,
        before_results = null, before_read = null;
  -- A source that said the same no longer disagrees.
  delete from athlete_record_gaps g
  where g.athlete_id = p_athlete and g.discipline = v_discipline and g.kind = v_kind
    and g.surface = v_surface and (g.settled = 'taken' or g.mark_value = v_value);
  return v_undo;
end $$;
revoke execute on function private.save_start_list_mark(uuid, uuid, jsonb)
  from public, anon, authenticated;

create or replace function private.wa_mark_replaces(
  p_discipline text, p_kind text, p_source text, p_old numeric, p_old_date date, p_new numeric,
  p_new_date date
) returns boolean
language sql stable set search_path = public as $$
  select (p_source is distinct from 'results' and p_source is distinct from 'start_list')
      or (p_source = 'start_list' and p_old = p_new)
      or is_better_mark(p_discipline, p_old, p_new)
      or (p_kind = 'sb'
          and coalesce(extract(year from p_old_date) < extract(year from p_new_date), true))
$$;

-- The rest of these three functions is their definition in force.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['admin_import_program(text,jsonb,jsonb)',
          'private.save_start_list_mark(v_athlete, ev ->> ''discipline'', v_mark)',
          'private.save_start_list_mark(v_athlete, v_event, v_mark)'],
    -- An import older than this migration wrote outdoor records.
    array['private.undo_program_import(admin_actions)',
          'r.surface = ''outdoor'' and r.source = ''start_list''',
          'r.surface = coalesce(v_mark ->> ''surface'', ''outdoor'')
      and r.source = ''start_list'''],
    array['private.undo_program_import(admin_actions)',
          'v_mark ->> ''kind'', ''outdoor'', v_mark);',
          'v_mark ->> ''kind'', coalesce(v_mark ->> ''surface'', ''outdoor''), v_mark);'],
    array['admin_wikidata_save_record(uuid,text,text,text,numeric,date,text)',
          '(r.source is distinct from ''results''
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value))',
          'private.wa_mark_replaces(r.discipline, r.kind, r.source, r.mark_value, r.record_date,
                                   excluded.mark_value, excluded.record_date)']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %: %', v_change[1], v_change[2];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;

-- The marks already written. Those of an indoor competition go, the latest import first, and the
-- outdoor file gets back what it had, unless the record changed since: giving the PDF again writes
-- them indoors.
do $$
declare
  v_mark jsonb;
begin
  for v_mark in
    select m.mark
    from admin_actions a
    join competitions c on c.slug = a.payload ->> 'competition' and c.venue = 'indoor'
    cross join lateral jsonb_array_elements(a.payload -> 'marks') with ordinality m (mark, n)
    where a.payload ->> 'action' = 'import_program' and jsonb_typeof(a.payload -> 'marks') = 'array'
    order by a.at desc, a.payload ->> 'written_at' desc, m.n desc
  loop
    perform 1 from athlete_records r
    where r.athlete_id = (v_mark ->> 'athlete')::uuid and r.discipline = v_mark ->> 'discipline'
      and r.kind = v_mark ->> 'kind' and r.surface = 'outdoor' and r.source = 'start_list'
      and r.mark = v_mark ->> 'mark'
    for update;
    if found then
      perform private.put_record_back((v_mark ->> 'athlete')::uuid, v_mark ->> 'discipline',
        v_mark ->> 'kind', 'outdoor', v_mark);
    end if;
  end loop;
end $$;
-- The first ones were written in January 2027: the SBs left are of this season.
update athlete_records set record_date = private.paris_today()
where source = 'start_list' and kind = 'sb' and record_date is null;
