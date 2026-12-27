-- A true mark that arrives while a wrong one holds the record is no longer lost (#2765). Until now
-- the correction of the wrong mark (#2304) skipped every event entered before it, even one whose
-- mark had changed since, and a record read on World Athletics meanwhile was thrown away.

comment on column athlete_records.before_results is
  'With result_event_id: { record: what stands under our results (null: no record), events: { event id: [its marks when our result came] }, never drawn again while unchanged }.';

-- The records already drawn only kept the events: their marks of today are the best we know.
update athlete_records r
set before_results = jsonb_set(r.before_results, '{events}', coalesce((
  select jsonb_object_agg(k.event_id, k.marks)
  from (select m.event_id, jsonb_agg(m.mark) as marks from private.event_marks m
        where m.athlete_id = r.athlete_id and r.before_results -> 'events' ? m.event_id::text
        group by m.event_id) k), '{}'))
where jsonb_typeof(r.before_results -> 'events') = 'array';

-- As in 20261227112396_sheet_records.sql, plus the marks of the events already entered.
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
  select coalesce(jsonb_object_agg(k.event_id, k.marks), '{}') into v_events
  from (select o.event_id, jsonb_agg(o.mark) as marks
        from private.event_marks o
        join events ev on ev.id = o.event_id
        join competitions c on c.id = ev.competition_id
        where o.athlete_id = p_athlete and o.event_id <> p_event
          and ev.discipline = e.discipline and not c.is_draft
        group by o.event_id) k;

  insert into athlete_records as r (athlete_id, discipline, kind, surface, mark, mark_value,
                                    record_date, meeting_name, source, result_event_id,
                                    before_results)
  select p_athlete, e.discipline, k.kind, e.venue, p_mark, value, e.day, e.meeting, 'results',
         p_event, jsonb_build_object('record', null, 'events', v_events)
  from unnest(p_kinds) as k(kind)
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name,
        source = 'results', result_event_id = excluded.result_event_id,
        before_results = case
          when r.source = 'results' and r.result_event_id is not null then r.before_results
          else jsonb_build_object('events', v_events, 'record', jsonb_build_object(
                 'mark', r.mark, 'mark_value', r.mark_value, 'record_date', r.record_date,
                 'meeting_name', r.meeting_name, 'source', r.source)) end
    where (r.kind = 'sb'
           and extract(year from r.record_date) < extract(year from excluded.record_date))
       or ((r.kind = 'pr' or r.record_date is null
            or extract(year from r.record_date) = extract(year from excluded.record_date))
           and is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
end $$;

-- As in 20261227112396_sheet_records.sql; an event entered before the mark taken away is drawn
-- again when its own mark has changed since.
create or replace function private.undo_result_in_records(p_athlete uuid, p_event uuid, p_mark text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rec athlete_records%rowtype;
  before athlete_records%rowtype;
  o record;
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
    if jsonb_typeof(rec.before_results -> 'record') = 'null' then
      delete from athlete_records
      where athlete_id = rec.athlete_id and discipline = rec.discipline and kind = rec.kind
        and surface = rec.surface;
    else
      before := jsonb_populate_record(null::athlete_records, rec.before_results -> 'record');
      update athlete_records
      set mark = before.mark, mark_value = before.mark_value, record_date = before.record_date,
          meeting_name = before.meeting_name, source = before.source,
          result_event_id = null, before_results = null
      where athlete_id = rec.athlete_id and discipline = rec.discipline and kind = rec.kind
        and surface = rec.surface;
    end if;
    for o in
      select m.event_id, m.mark
      from private.event_marks m
      join events ev on ev.id = m.event_id
      join competitions c on c.id = ev.competition_id
      where m.athlete_id = p_athlete and ev.discipline = rec.discipline and c.venue = rec.surface
        and (rec.before_results -> 'events' -> m.event_id::text @> to_jsonb(m.mark)) is not true
      order by ev.starts_at, ev.id
    loop
      perform private.apply_result_to_records(p_athlete, o.event_id, o.mark, array[rec.kind]);
    end loop;
    -- Drawn again, the record still goes back to the same point.
    update athlete_records set before_results = rec.before_results
    where athlete_id = rec.athlete_id and discipline = rec.discipline and kind = rec.kind
      and surface = rec.surface and source = 'results' and result_event_id is not null;
  end loop;
end $$;

-- Whether a mark read on World Athletics replaces an unverified record: always, except one of our
-- results when it is better (or, for an SB, from the same year and better).
create function private.wa_mark_replaces(
  p_discipline text, p_kind text, p_source text, p_old numeric, p_old_date date,
  p_new numeric, p_new_date date
) returns boolean language sql stable set search_path = public as $$
  select p_source is distinct from 'results'
      or is_better_mark(p_discipline, p_old, p_new)
      or (p_kind = 'sb'
          and coalesce(extract(year from p_old_date) < extract(year from p_new_date), true))
$$;
revoke execute on function
  private.wa_mark_replaces(text, text, text, numeric, date, numeric, date)
  from public, anon, authenticated;

-- As in 20261220170000_athletes_world_athletics.sql; a mark that does not replace one of our
-- results takes the place of the record under it. True when the record itself is written.
create or replace function admin_wa_save_record(
  p_athlete uuid, p_world_athletics_id text, p_discipline text, p_kind text, p_surface text,
  p_mark text, p_value numeric, p_date date, p_meeting text
) returns boolean language plpgsql security definer set search_path = public as $$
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
     source)
  values (p_athlete, p_discipline, p_kind, p_surface, p_mark, p_value, p_date, left(p_meeting, 200),
          false, 'world_athletics')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'world_athletics'
    where not r.verified
      and private.wa_mark_replaces(r.discipline, r.kind, r.source, r.mark_value, r.record_date,
                                   excluded.mark_value, excluded.record_date);
  get diagnostics written = row_count;
  if written = 0 then
    -- One of our results holds the record: the mark read waits under it, in case it is corrected.
    update athlete_records r
    set before_results = jsonb_set(r.before_results, '{record}', jsonb_build_object(
          'mark', p_mark, 'mark_value', p_value, 'record_date', p_date,
          'meeting_name', left(p_meeting, 200), 'source', 'world_athletics'))
    where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = p_kind
      and r.surface = p_surface and r.source = 'results' and r.result_event_id is not null
      and private.wa_mark_replaces(r.discipline, r.kind, r.before_results #>> '{record,source}',
                                   (r.before_results #>> '{record,mark_value}')::numeric,
                                   (r.before_results #>> '{record,record_date}')::date,
                                   p_value, p_date);
  end if;
  return written > 0;
end $$;
