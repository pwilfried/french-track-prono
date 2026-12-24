-- #2420 (v0.67), found by the v0.66.1 break check (#2412): an athlete of a published Manager express
-- evening who leaves the start list is a withdrawal (DNS, 20261224120000_express_evening_keeps_its_rows.sql).
--
-- - A withdrawal is not a result: before the start, an event whose only performances are DNS still
--   changes its time (admin_update_event, FT061 only for another performance or a result). The
--   evening's lock follows the event (20261224110000_express_lock_follows_events.sql).
-- - Before the event's start, an athlete put back on the start list (their entry written again by
--   set_start_list) is no longer a withdrawal: their DNS goes, and players can pick them again.
--   After the start, the withdrawal stays: the evening is locked and teams score as they were.

create function private.express_entry_comes_back() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from event_performances ep
  using events e
  where ep.event_id = new.event_id and ep.athlete_id = new.athlete_id and ep.status = 'dns'
    and e.id = new.event_id and e.starts_at > now()
    and exists (select 1 from express_prices p
                join express_evenings v on v.id = p.evening_id
                where p.event_id = new.event_id and p.athlete_id = new.athlete_id
                  and v.published_at is not null);
  return null;
end $$;
revoke execute on function private.express_entry_comes_back() from public, anon, authenticated;
create trigger trg_express_entry_comes_back after insert or update of season_best on entries
  for each row execute function private.express_entry_comes_back();

create or replace function admin_update_event(
  p_slug text, p_round text, p_starts_at timestamptz, p_lock_at timestamptz,
  p_reopen boolean default false, p_reason text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_round text;
  v_starts timestamptz;
  v_lock timestamptz;
  v_new_lock timestamptz;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not is_admin() then
    raise exception 'only an admin can edit an event' using errcode = '42501';
  end if;
  select id, round, starts_at, lock_at into v_event, v_round, v_starts, v_lock
  from events where slug = p_slug for update;
  if v_event is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  if v_lock <= now()
     and (p_round <> v_round or p_starts_at <> v_starts or coalesce(p_reopen, false))
     and (v_reason is null or length(v_reason) > 200) then
    raise exception 'a locked event changes only with a reason' using errcode = 'FT074';
  end if;
  if p_round <> v_round and exists (select 1 from predictions where event_id = v_event) then
    raise exception 'the event was predicted' using errcode = 'FT008';
  end if;
  v_new_lock := case when v_lock <= now() and not coalesce(p_reopen, false)
                     then least(v_lock, p_starts_at) else p_lock_at end;
  if v_new_lock > now()
     and (exists (select 1 from results where event_id = v_event)
          or exists (select 1 from event_performances
                     where event_id = v_event and status <> 'dns')) then
    raise exception 'the event has a result' using errcode = 'FT061';
  end if;
  update events set round = p_round, starts_at = p_starts_at, lock_at = v_new_lock where id = v_event;
  perform private.log_admin_action('edit_competition', v_event,
    jsonb_strip_nulls(jsonb_build_object('event', p_slug, 'round', p_round, 'starts_at', p_starts_at,
                                         'lock_at', v_new_lock,
                                         'reason', case when v_lock <= now() then v_reason end)));
  if v_lock <= now() and v_new_lock > now() then
    perform private.log_admin_action('reopen_event', v_event,
      jsonb_build_object('lock_at', v_lock, 'reason', v_reason));
  end if;
end $$;

revoke execute on function admin_update_event(text, text, timestamptz, timestamptz, boolean, text)
  from public, anon;
grant execute on function admin_update_event(text, text, timestamptz, timestamptz, boolean, text)
  to authenticated;
