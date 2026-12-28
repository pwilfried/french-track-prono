-- A page or an item read at the very moment the admin unlinks it leaves nothing on the athlete
-- (#2799). The reading now locks the athlete before it checks the link: it waits for a removal under
-- way, then finds no link; a removal waits for a reading under way, then forgets what it wrote.
-- No deadlock between them: both take the athlete first, then the records. A shared lock: two
-- readings of an athlete do not wait for each other, nor does a result being entered.

-- As in 20261228092798_unlinked_page_gives_records_back.sql, with the lock.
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
  perform 1 from athletes
  where id = p_athlete and world_athletics_id = p_world_athletics_id
  for share;
  if not found or not exists (select 1 from disciplines where name = p_discipline) then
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
        before_read = private.before_reading(r, 'world_athletics')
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
          'before_read', private.before_without_source(r.before_results, 'world_athletics')))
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
  perform 1 from athletes where id = p_athlete and wikidata_id = p_wikidata_id for share;
  if not found then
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
        before_read = private.before_reading(r, 'wikidata')
    where not r.verified
      and r.source is distinct from 'world_athletics'
      and (r.source is distinct from 'results'
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  get diagnostics written = row_count;
  return written > 0;
end $$;
