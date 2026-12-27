-- Reopening a record gap no longer loses a better result entered since the admin took the value read
-- (#2788). « take » now also keeps the marks our events held at that moment; « reopen » puts the
-- record replaced back, then draws the marks entered or corrected since. A result the admin had set
-- aside by hand before is among the marks kept, so it does not come back.

-- The marks an athlete holds in a discipline, drafts left out: { event id: [marks] }.
create function private.marks_by_event(p_athlete uuid, p_discipline text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(k.event_id, k.marks), '{}')
  from (select m.event_id, jsonb_agg(m.mark) as marks
        from private.event_marks m
        join events ev on ev.id = m.event_id
        join competitions c on c.id = ev.competition_id
        where m.athlete_id = p_athlete and ev.discipline = p_discipline and not c.is_draft
        group by m.event_id) k
$$;
revoke execute on function private.marks_by_event(uuid, text) from public, anon, authenticated;

-- Applies to one record the marks that are not among p_known (as marks_by_event gives them).
create function private.draw_results_since(
  p_athlete uuid, p_discipline text, p_kind text, p_surface text, p_known jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  o record;
  -- One of our results already holds the record: it keeps its own way back.
  held boolean := exists (
    select 1 from athlete_records
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = p_surface and source = 'results' and result_event_id is not null);
begin
  for o in
    select m.event_id, m.mark
    from private.event_marks m
    join events ev on ev.id = m.event_id
    join competitions c on c.id = ev.competition_id
    where m.athlete_id = p_athlete and ev.discipline = p_discipline and c.venue = p_surface
      and (p_known -> m.event_id::text @> to_jsonb(m.mark)) is not true
    order by ev.starts_at, ev.id
  loop
    perform private.apply_result_to_records(p_athlete, o.event_id, o.mark, array[p_kind]);
  end loop;
  if not held then
    -- Corrected later, the result drawn lets the others drawn with it come out.
    update athlete_records
    set before_results = jsonb_set(before_results, '{events}', coalesce(p_known, '{}'))
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = p_surface and source = 'results' and result_event_id is not null;
  end if;
end $$;
revoke execute on function private.draw_results_since(uuid, text, text, text, jsonb)
  from public, anon, authenticated;

-- The gaps already taken: the marks of today are the best we know.
update athlete_record_gaps
set previous = previous
  || jsonb_build_object('events', private.marks_by_event(athlete_id, discipline))
where settled = 'taken' and previous is not null;

-- As in 20261227132765_hidden_record_marks.sql, with marks_by_event.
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

-- As in 20261227132765_hidden_record_marks.sql, with draw_results_since.
create or replace function private.undo_result_in_records(p_athlete uuid, p_event uuid, p_mark text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  rec athlete_records%rowtype;
  before athlete_records%rowtype;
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
    perform private.draw_results_since(p_athlete, rec.discipline, rec.kind, rec.surface,
      rec.before_results -> 'events');
  end loop;
end $$;

-- As in 20261227152766_reopened_gap_corrected_mark.sql, plus the marks known at « take » and the
-- results entered since at « reopen ». Error codes: 42501 not an admin, 22023 invalid choice.
create or replace function admin_settle_record_gap(
  p_athlete uuid, p_discipline text, p_kind text, p_choice text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  gap athlete_record_gaps%rowtype;
  rec athlete_records%rowtype;
  before athlete_records%rowtype;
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
        meeting_name = gap.meeting_name, verified = false, source = gap.source
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  else
    update athlete_record_gaps set settled = null, previous = null
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
    if gap.settled = 'taken' and gap.previous is not null then
      -- Over the current row: a gap taken before #2766 has no event of its own, the row still
      -- carries it.
      before := jsonb_populate_record(rec, gap.previous);
      update athlete_records
      set mark = before.mark, mark_value = before.mark_value, record_date = before.record_date,
          meeting_name = before.meeting_name, verified = before.verified, source = before.source,
          result_event_id = before.result_event_id, before_results = before.before_results
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
        and surface = 'outdoor';
      -- Does nothing while the event still holds the mark, nor on a record of another source.
      perform private.undo_result_in_records(p_athlete, before.result_event_id, before.mark);
      perform private.draw_results_since(p_athlete, p_discipline, p_kind, 'outdoor',
        gap.previous -> 'events');
    end if;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind,
      'gap', p_choice, 'mark', gap.mark));
  return true;
end $$;
