-- Reopening a record gap no longer brings back a mark corrected since (#2766). « take » kept the
-- mark it replaced without the event it came from: a result corrected afterwards (#2304) could not
-- be told from a true one. It now keeps the whole record, and « reopen » takes away a mark its
-- event no longer holds, as the correction would have done.
-- As in 20261220170000_athletes_world_athletics.sql otherwise. Error codes: 42501 not an admin,
-- 22023 invalid choice.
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
      -- Over the current row: a gap taken before this migration has no event of its own, the row
      -- still carries it.
      before := jsonb_populate_record(rec, gap.previous);
      update athlete_records
      set mark = before.mark, mark_value = before.mark_value, record_date = before.record_date,
          meeting_name = before.meeting_name, verified = before.verified, source = before.source,
          result_event_id = before.result_event_id, before_results = before.before_results
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
        and surface = 'outdoor';
      -- Does nothing while the event still holds the mark, nor on a record of another source.
      perform private.undo_result_in_records(p_athlete, before.result_event_id, before.mark);
    end if;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind,
      'gap', p_choice, 'mark', gap.mark));
  return true;
end $$;
