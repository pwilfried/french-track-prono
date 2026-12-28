-- A page or an item no longer linked gives back the records its marks had replaced (#2798). Until
-- now the record read was deleted with the link: the one of our results, or the one typed by the
-- admin, was lost. A record read elsewhere now keeps what it replaced (before_read), wherever it
-- stands: in its row, under one of our results (before_results) or under another source.

alter table athlete_records add column before_read jsonb;
comment on column athlete_records.before_read is
  'With source = wikidata or world_athletics: { record: the record the source replaced (null: no record), events: { event id: [its marks when it was read] } }. Put back when the link goes.';

-- The record of a row, as before_read and before_results keep it: without its key, and without the
-- way back of a source it no longer has.
create function private.kept_record(r athlete_records) returns jsonb
language sql immutable set search_path = public as $$
  select to_jsonb(r) - array['athlete_id', 'discipline', 'kind', 'surface']
    - case when r.source = 'results' then '{}'::text[]
           else array['result_event_id', 'before_results'] end
    - case when r.source in ('wikidata', 'world_athletics') then '{}'::text[]
           else array['before_read'] end
$$;
revoke execute on function private.kept_record(athlete_records) from public, anon, authenticated;

-- What stood before a record ({ record, events }, as before_read and before_results keep it),
-- without what this source gave. p_under_result: it stands under one of our results.
create function private.before_without_source(p_before jsonb, p_source text, p_under_result boolean)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  rec jsonb := nullif(p_before -> 'record', 'null');
begin
  if rec is null then
    return p_before;
  end if;
  if rec ->> 'source' = p_source then
    return private.before_without_source(
      -- Read before #2798: what it replaced is not known.
      coalesce(nullif(rec -> 'before_read', 'null'), jsonb_set(p_before, '{record}', 'null')),
      p_source, p_under_result);
  end if;
  if rec ->> 'source' = 'results' and rec ->> 'result_event_id' is not null then
    -- Under another of our results, this one is no record to keep: its event is drawn again.
    if p_under_result then
      return private.before_without_source(rec -> 'before_results', p_source, true);
    end if;
    return jsonb_set(p_before, '{record,before_results}',
      private.before_without_source(rec -> 'before_results', p_source, true));
  end if;
  if nullif(rec -> 'before_read', 'null') is not null then
    return jsonb_set(p_before, '{record,before_read}',
      private.before_without_source(rec -> 'before_read', p_source, false));
  end if;
  return p_before;
end $$;
revoke execute on function private.before_without_source(jsonb, text, boolean)
  from public, anon, authenticated;

-- What a mark read replaces when it takes the place of this record.
create function private.before_reading(r athlete_records, p_source text) returns jsonb
language sql stable security definer set search_path = public as $$
  select private.before_without_source(
    jsonb_build_object('record', private.kept_record(r),
                       'events', private.marks_by_event(r.athlete_id, r.discipline)),
    p_source, false)
$$;
revoke execute on function private.before_reading(athlete_records, text)
  from public, anon, authenticated;

-- Puts back what stood before a record ({ record, events }), then draws the marks entered or
-- corrected since.
create function private.put_record_back(
  p_athlete uuid, p_discipline text, p_kind text, p_surface text, p_before jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  before athlete_records%rowtype;
begin
  if nullif(p_before -> 'record', 'null') is null then
    delete from athlete_records
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = p_surface;
  else
    before := jsonb_populate_record(null::athlete_records, p_before -> 'record');
    update athlete_records
    set mark = before.mark, mark_value = before.mark_value, record_date = before.record_date,
        meeting_name = before.meeting_name, verified = coalesce(before.verified, verified),
        source = before.source, result_event_id = before.result_event_id,
        before_results = before.before_results, before_read = before.before_read
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = p_surface;
    -- Does nothing while the event still holds the mark, nor on a record of another source.
    perform private.undo_result_in_records(p_athlete, before.result_event_id, before.mark);
  end if;
  perform private.draw_results_since(p_athlete, p_discipline, p_kind, p_surface,
    p_before -> 'events');
end $$;
revoke execute on function private.put_record_back(uuid, text, text, text, jsonb)
  from public, anon, authenticated;

-- The records already read. A gap taken kept the record it replaced; a record that replaced one of
-- our results still carries what stood under it; for the others, the marks of today are the best we
-- know.
update athlete_records r
set before_read = case
  when g.previous is not null then private.before_without_source(
    jsonb_build_object('record', g.previous - 'events', 'events', g.previous -> 'events'),
    r.source, false)
  when r.result_event_id is not null and r.before_results is not null
    then private.before_without_source(r.before_results, r.source, false)
  else jsonb_build_object('record', null,
                          'events', private.marks_by_event(r.athlete_id, r.discipline)) end
from athlete_records k
left join athlete_record_gaps g
  on g.athlete_id = k.athlete_id and g.discipline = k.discipline and g.kind = k.kind
  and g.surface = k.surface and g.settled = 'taken'
where k.athlete_id = r.athlete_id and k.discipline = r.discipline and k.kind = r.kind
  and k.surface = r.surface and r.source in ('wikidata', 'world_athletics') and not r.verified;
-- The same for a mark taken that waits under one of our results.
update athlete_records r
set before_results = jsonb_set(r.before_results, '{record,before_read}',
  private.before_without_source(
    jsonb_build_object('record', g.previous - 'events', 'events', g.previous -> 'events'),
    g.source, false))
from athlete_record_gaps g
where g.athlete_id = r.athlete_id and g.discipline = r.discipline and g.kind = r.kind
  and g.surface = r.surface and g.settled = 'taken' and g.previous is not null
  and r.source = 'results' and r.before_results #>> '{record,source}' = g.source;

-- As in 20261227172786_forgotten_waiting_marks.sql, but what the source had replaced comes back.
create or replace function private.forget_read_records(p_athlete uuid, p_source text) returns void
language plpgsql security definer set search_path = public as $$
declare
  rec athlete_records%rowtype;
begin
  delete from athlete_record_gaps where athlete_id = p_athlete and source = p_source;
  -- Under our results and under the other source first: the draw below reads these rows.
  update athlete_records r
  set before_results = k.before_results, before_read = k.before_read,
      -- A typed record that waits again under our result protects it again.
      verified = r.verified or (r.source = 'results'
        and coalesce((k.before_results #>> '{record,verified}')::boolean, false))
  from (select o.discipline, o.kind, o.surface,
               private.before_without_source(o.before_results, p_source, true) as before_results,
               private.before_without_source(o.before_read, p_source, false) as before_read
        from athlete_records o where o.athlete_id = p_athlete) k
  where r.athlete_id = p_athlete and r.discipline = k.discipline and r.kind = k.kind
    and r.surface = k.surface
    and (r.before_results is distinct from k.before_results
         or r.before_read is distinct from k.before_read);
  for rec in
    select * from athlete_records
    where athlete_id = p_athlete and source = p_source and not verified
    for update
  loop
    perform private.put_record_back(p_athlete, rec.discipline, rec.kind, rec.surface,
      -- Not known (a merged athlete): the record goes, the marks of today do not come out.
      coalesce(rec.before_read, jsonb_build_object('record', null,
        'events', private.marks_by_event(p_athlete, rec.discipline))));
  end loop;
end $$;

-- As in 20261227232788_reopened_gap_later_result.sql, with put_record_back.
create or replace function private.undo_result_in_records(p_athlete uuid, p_event uuid, p_mark text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rec athlete_records%rowtype;
begin
  if exists (select 1 from private.event_marks
             where athlete_id = p_athlete and event_id = p_event and mark = p_mark) then
    return;
  end if;
  -- The mark too: merging a duplicate athlete can write another one over it.
  for rec in
    select * from athlete_records
    where athlete_id = p_athlete and source = 'results' and result_event_id = p_event
      and mark = p_mark
    for update
  loop
    perform private.put_record_back(p_athlete, rec.discipline, rec.kind, rec.surface,
      rec.before_results);
  end loop;
end $$;

-- As in 20261227232788_reopened_gap_later_result.sql, but the record under our result keeps its own
-- way back and its protection.
create or replace function private.apply_result_to_records(
  p_athlete uuid, p_event uuid, p_mark text, p_kinds text[]
) returns void
language plpgsql security definer set search_path = public as $$
declare
  value numeric := parse_mark(p_mark);
  e record;
  v_events jsonb;
begin
  if value is null then
    return;
  end if;
  select ev.discipline, ev.starts_at::date as day, c.name as meeting, c.is_draft, c.venue into e
  from events ev join competitions c on c.id = ev.competition_id
  where ev.id = p_event;
  if e.is_draft then
    return;
  end if;
  v_events := private.marks_by_event(p_athlete, e.discipline) - p_event::text;

  insert into athlete_records as r (athlete_id, discipline, kind, surface, mark, mark_value,
                                    record_date, meeting_name, source, result_event_id,
                                    before_results)
  select p_athlete, e.discipline, k.kind, e.venue, p_mark, value, e.day, e.meeting, 'results',
         p_event, jsonb_build_object('record', null, 'events', v_events)
  from unnest(p_kinds) as k(kind)
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name,
        source = 'results', result_event_id = excluded.result_event_id, before_read = null,
        before_results = case
          when r.source = 'results' and r.result_event_id is not null then r.before_results
          else jsonb_build_object('events', v_events, 'record', private.kept_record(r)) end
    where (r.kind = 'sb'
           and extract(year from r.record_date) < extract(year from excluded.record_date))
       or ((r.kind = 'pr' or r.record_date is null
            or extract(year from r.record_date) = extract(year from excluded.record_date))
           and is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
end $$;

-- As in 20261227132765_hidden_record_marks.sql, plus what the mark read replaces.
create or replace function admin_wa_save_record(
  p_athlete uuid, p_world_athletics_id text, p_discipline text, p_kind text, p_surface text,
  p_mark text, p_value numeric, p_date date, p_meeting text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  written int;
  protected numeric;
begin
  if p_kind is null or p_kind not in ('pr', 'sb')
     or p_surface is null or p_surface not in ('outdoor', 'indoor')
     or p_mark is null or char_length(p_mark) not between 1 and 40
     or p_value is null or p_value <= 0 then
    raise exception 'invalid record' using errcode = '22023';
  end if;
  if not exists (select 1 from athletes
                 where id = p_athlete and world_athletics_id = p_world_athletics_id)
     or not exists (select 1 from disciplines where name = p_discipline) then
    return false;
  end if;
  select r.mark_value into protected from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = p_kind
    and r.surface = p_surface and r.verified;
  if found then
    if protected = p_value then
      delete from athlete_record_gaps
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
        and surface = p_surface;
    else
      insert into athlete_record_gaps as g
        (athlete_id, discipline, kind, surface, source, mark, mark_value, record_date, meeting_name)
      values (p_athlete, p_discipline, p_kind, p_surface, 'world_athletics', p_mark, p_value,
              p_date, left(p_meeting, 200))
      on conflict (athlete_id, discipline, kind, surface) do update
        set source = excluded.source, mark = excluded.mark, mark_value = excluded.mark_value,
            record_date = excluded.record_date, meeting_name = excluded.meeting_name, read_at = now(),
            settled = case when g.mark_value = excluded.mark_value then g.settled end,
            previous = case when g.mark_value = excluded.mark_value then g.previous end;
    end if;
    return false;
  end if;
  insert into athlete_records as r
    (athlete_id, discipline, kind, surface, mark, mark_value, record_date, meeting_name, verified,
     source, before_read)
  values (p_athlete, p_discipline, p_kind, p_surface, p_mark, p_value, p_date, left(p_meeting, 200),
          false, 'world_athletics', jsonb_build_object('record', null,
            'events', private.marks_by_event(p_athlete, p_discipline)))
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'world_athletics',
        before_read = case when r.source = 'world_athletics' then r.before_read
                           else private.before_reading(r, 'world_athletics') end
    where not r.verified
      and private.wa_mark_replaces(r.discipline, r.kind, r.source, r.mark_value, r.record_date,
                                   excluded.mark_value, excluded.record_date);
  get diagnostics written = row_count;
  if written = 0 then
    -- One of our results holds the record: the mark read waits under it, in case it is corrected.
    update athlete_records r
    set before_results = jsonb_set(r.before_results, '{record}', jsonb_build_object(
          'mark', p_mark, 'mark_value', p_value, 'record_date', p_date,
          'meeting_name', left(p_meeting, 200), 'source', 'world_athletics',
          'before_read', case when r.before_results #>> '{record,source}' = 'world_athletics'
                              then r.before_results #> '{record,before_read}'
                              else private.before_without_source(r.before_results,
                                                                 'world_athletics', false) end))
    where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = p_kind
      and r.surface = p_surface and r.source = 'results' and r.result_event_id is not null
      and private.wa_mark_replaces(r.discipline, r.kind, r.before_results #>> '{record,source}',
                                   (r.before_results #>> '{record,mark_value}')::numeric,
                                   (r.before_results #>> '{record,record_date}')::date,
                                   p_value, p_date);
  end if;
  return written > 0;
end $$;

-- The same for the PB of Wikidata.
create or replace function admin_wikidata_save_record(
  p_athlete uuid, p_wikidata_id text, p_discipline text,
  p_mark text, p_value numeric, p_date date, p_meeting text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  written int;
  protected numeric;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if not exists (select 1 from athletes where id = p_athlete and wikidata_id = p_wikidata_id) then
    return false;
  end if;
  select r.mark_value into protected from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = 'pr'
    and r.surface = 'outdoor' and r.verified;
  if found then
    if protected = p_value then
      delete from athlete_record_gaps
      where athlete_id = p_athlete and discipline = p_discipline and kind = 'pr'
        and surface = 'outdoor' and source = 'wikidata';
    else
      insert into athlete_record_gaps as g
        (athlete_id, discipline, kind, surface, source, mark, mark_value, record_date, meeting_name)
      values (p_athlete, p_discipline, 'pr', 'outdoor', 'wikidata', p_mark, p_value, p_date,
              left(p_meeting, 200))
      on conflict (athlete_id, discipline, kind, surface) do update
        set source = excluded.source, mark = excluded.mark, mark_value = excluded.mark_value,
            record_date = excluded.record_date, meeting_name = excluded.meeting_name, read_at = now(),
            settled = case when g.mark_value = excluded.mark_value then g.settled end,
            previous = case when g.mark_value = excluded.mark_value then g.previous end
        where g.source = 'wikidata';
    end if;
    return false;
  end if;
  insert into athlete_records as r
    (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, verified, source,
     before_read)
  values (p_athlete, p_discipline, 'pr', p_mark, p_value, p_date, p_meeting, false, 'wikidata',
          jsonb_build_object('record', null,
            'events', private.marks_by_event(p_athlete, p_discipline)))
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'wikidata',
        before_read = case when r.source = 'wikidata' then r.before_read
                           else private.before_reading(r, 'wikidata') end
    where not r.verified
      and r.source is distinct from 'world_athletics'
      and (r.source is distinct from 'results'
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  get diagnostics written = row_count;
  return written > 0;
end $$;

-- As in 20261227232788_reopened_gap_later_result.sql, with before_read and put_record_back. Error
-- codes: 42501 not an admin, 22023 invalid choice.
create or replace function admin_settle_record_gap(
  p_athlete uuid, p_discipline text, p_kind text, p_choice text
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  gap athlete_record_gaps%rowtype;
  rec athlete_records%rowtype;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_choice is null or p_choice not in ('keep', 'take', 'reopen') then
    raise exception 'invalid choice' using errcode = '22023';
  end if;
  select * into gap from athlete_record_gaps
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
    and surface = 'outdoor'
  for update;
  if not found or (p_choice = 'reopen') = (gap.settled is null) then
    return false;
  end if;
  select * into rec from athlete_records
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
    and surface = 'outdoor'
  for update;

  if p_choice = 'keep' then
    update athlete_record_gaps set settled = 'kept'
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  elsif p_choice = 'take' then
    update athlete_record_gaps set settled = 'taken', previous = to_jsonb(rec)
      || jsonb_build_object('events', private.marks_by_event(p_athlete, p_discipline))
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
    update athlete_records
    set mark = gap.mark, mark_value = gap.mark_value, record_date = gap.record_date,
        meeting_name = gap.meeting_name, verified = false, source = gap.source,
        before_read = private.before_reading(rec, gap.source)
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  else
    update athlete_record_gaps set settled = null, previous = null
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
    if gap.settled = 'taken' and gap.previous is not null then
      -- Over the current row: a gap taken before #2766 has no event of its own, the row still
      -- carries it.
      perform private.put_record_back(p_athlete, p_discipline, p_kind, 'outdoor',
        jsonb_build_object('record', to_jsonb(rec) || (gap.previous - 'events'),
                           'events', gap.previous -> 'events'));
    end if;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind,
      'gap', p_choice, 'mark', gap.mark));
  return true;
end $$;
