-- Every mark of a results sheet reaches the PB and the SB of its athlete (#2396). Until now they
-- followed `results`, where admin_set_performances only copies places 1 to 3: a fourth place that
-- beat their PB kept the old one. The marks of both tables now count the same, a corrected sheet
-- follows #2304 for every place, and an indoor competition gives indoor records. The boxes « PB »
-- and « SB » of the sheet decide nothing here: a mark that beats no record overwrites none.
-- The sheets already entered are not drawn again; publishing a draft draws its own.

create index if not exists event_performances_athlete on event_performances (athlete_id);

-- The marks entered: the sheet of an event, and its podium in `results` (the same marks, or alone
-- for a result entered without a sheet).
create view private.event_marks as
  select event_id, athlete_id, mark from event_performances where mark is not null
  union
  select event_id, athlete_id, mark from results where mark is not null;
revoke all on private.event_marks from public, anon, authenticated;

-- As in 20261227102304_corrected_result_records.sql, with every mark of the sheets, the surface of
-- the competition, and an SB without a date beaten by any better mark (its year is unknown).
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
  select coalesce(jsonb_agg(distinct o.event_id), '[]') into v_events
  from private.event_marks o
  join events ev on ev.id = o.event_id
  join competitions c on c.id = ev.competition_id
  where o.athlete_id = p_athlete and o.event_id <> p_event
    and ev.discipline = e.discipline and not c.is_draft;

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

-- As in 20261227102304_corrected_result_records.sql. A sheet sent again writes both tables one
-- after the other: a mark one of them still holds is not taken away, and the corrected mark of the
-- same event, when already written, is drawn again with the others of the same surface.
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
        and not rec.before_results -> 'events' ? m.event_id::text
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

-- The same trigger function as on `results`.
create trigger update_records_from_result
  after insert or delete or update of mark on event_performances
  for each row execute function update_records_from_result();

-- As in 20261214190000_draft_competition_results.sql; publishing draws the records of every mark
-- of the sheets, not only the podiums. Error codes: 42501 not an admin, FT004 unknown competition.
create or replace function admin_publish_competition(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin can publish a competition' using errcode = '42501';
  end if;
  if not exists (select 1 from competitions where slug = p_slug) then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  update competitions set is_draft = false where slug = p_slug and is_draft
  returning id, name into v_id, v_name;
  if found then
    update event_performances p set mark = p.mark
    from events e where e.id = p.event_id and e.competition_id = v_id and p.mark is not null;
    update results r set mark = r.mark
    from events e where e.id = r.event_id and e.competition_id = v_id and r.mark is not null;
    -- Published together, none of these marks came before the others: correcting one brings the
    -- next one out (#2304).
    update athlete_records r
    set before_results = jsonb_set(r.before_results, '{events}', (r.before_results -> 'events')
          - array(select id::text from events where competition_id = v_id))
    from events e
    where e.id = r.result_event_id and e.competition_id = v_id and r.source = 'results';
    perform private.log_admin_action('publish_competition', null,
      jsonb_build_object('competition', p_slug, 'name', v_name));
  end if;
end $$;
