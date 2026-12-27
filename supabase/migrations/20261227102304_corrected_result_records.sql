-- A corrected result gives back the PB and the SB its mark had replaced (#2304). Until now a typing
-- mistake (10.12 for 10.92) stayed the record of the athlete, hence in the suggested odds and the
-- Manager price. A record drawn from a result now remembers its event and what stood before our
-- results; taking the mark away (a sheet sent again, a result deleted or changed) puts that back,
-- then draws the other results entered since. A record written since by another source does not
-- move, nor one drawn before this migration: what it replaced was not kept.

alter table athlete_records
  add column result_event_id uuid,
  add column before_results jsonb;
comment on column athlete_records.result_event_id is
  'The event whose result set this record; it only means something while source = results.';
comment on column athlete_records.before_results is
  'With result_event_id: { record: what our results replaced (null: no record), events: the events whose result was already in then, never drawn again }.';

-- The other results of an athlete are read each time one gives a record.
create index results_athlete on results (athlete_id);

-- One result line: the PB improves when beaten; the SB improves when beaten in the same year, and
-- restarts with a result of a later year. As in 20261220170000_athletes_world_athletics.sql
-- (outdoor records, nothing from a draft), plus what the record replaced.
create function private.apply_result_to_records(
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
  select ev.discipline, ev.starts_at::date as day, c.name as meeting, c.is_draft into e
  from events ev join competitions c on c.id = ev.competition_id
  where ev.id = p_event;
  if e.is_draft then
    return;
  end if;
  select coalesce(jsonb_agg(o.event_id), '[]') into v_events
  from results o
  join events ev on ev.id = o.event_id
  join competitions c on c.id = ev.competition_id
  where o.athlete_id = p_athlete and o.event_id <> p_event
    and ev.discipline = e.discipline and not c.is_draft;

  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, record_date,
                                    meeting_name, source, result_event_id, before_results)
  select p_athlete, e.discipline, k.kind, p_mark, value, e.day, e.meeting, 'results', p_event,
         jsonb_build_object('record', null, 'events', v_events)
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
    where case r.kind
      when 'pr' then is_better_mark(r.discipline, r.mark_value, excluded.mark_value)
      else extract(year from r.record_date) < extract(year from excluded.record_date)
           or (extract(year from r.record_date) = extract(year from excluded.record_date)
               and is_better_mark(r.discipline, r.mark_value, excluded.mark_value)) end;
end $$;
revoke execute on function private.apply_result_to_records(uuid, uuid, text, text[])
  from public, anon, authenticated;

-- One result line taken away: the records it set go back to what stood before our results, then
-- the results entered since are drawn again, oldest event first. `verified` never follows a result.
create function private.undo_result_in_records(p_athlete uuid, p_event uuid, p_mark text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rec athlete_records%rowtype;
  before athlete_records%rowtype;
  o record;
begin
  -- An athlete being deleted takes their records away with them.
  if not exists (select 1 from athletes where id = p_athlete) then
    return;
  end if;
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
      select r.event_id, r.mark
      from results r join events ev on ev.id = r.event_id
      where r.athlete_id = p_athlete and r.event_id <> p_event and ev.discipline = rec.discipline
        and not rec.before_results -> 'events' ? r.event_id::text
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
revoke execute on function private.undo_result_in_records(uuid, uuid, text)
  from public, anon, authenticated;

create or replace function update_records_from_result() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- The same mark written again (a draft published) takes nothing away.
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.mark is distinct from new.mark) then
    perform private.undo_result_in_records(old.athlete_id, old.event_id, old.mark);
  end if;
  if tg_op <> 'DELETE' then
    perform private.apply_result_to_records(new.athlete_id, new.event_id, new.mark, array['pr', 'sb']);
  end if;
  return null;
end $$;

drop trigger update_records_from_result on results;
create trigger update_records_from_result
  after insert or delete or update of mark on results
  for each row execute function update_records_from_result();
