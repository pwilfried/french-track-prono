-- #3370: the records form sends the PB and the SB together. A mark of a start list PDF sent back
-- unchanged, with no date (the form leaves it empty: the day on file only says when the PDF was
-- read), keeps its source and its day. The rest is the definition in force.
create or replace function admin_set_athlete_record(
  p_athlete uuid, p_discipline text, p_kind text, p_mark text, p_value numeric, p_date date
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_kind not in ('pr', 'sb') then
    raise exception 'only PR and SB are entered here' using errcode = '22023';
  end if;
  if p_date is null and exists (
    select 1 from athlete_records r
    where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = p_kind
      and r.surface = 'outdoor' and r.source = 'start_list' and r.mark = p_mark
  ) then
    return;
  end if;
  if p_mark is null or p_mark = '' then
    delete from athlete_records
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  else
    insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
    values (p_athlete, p_discipline, p_kind, p_mark, p_value, p_date, true, 'admin')
    on conflict (athlete_id, discipline, kind, surface) do update
      set mark = excluded.mark, mark_value = excluded.mark_value,
          record_date = excluded.record_date, meeting_name = null, verified = true, source = 'admin';
    delete from athlete_record_gaps g
    where g.athlete_id = p_athlete and g.discipline = p_discipline and g.kind = p_kind
      and g.surface = 'outdoor' and (g.settled = 'taken' or g.mark_value = p_value);
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind, 'mark', p_mark));
end $$;
