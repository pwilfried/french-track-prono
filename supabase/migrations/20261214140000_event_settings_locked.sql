-- After its lock, an event's settings (time, round, lock) change only through « Corriger une
-- erreur », with a reason (#1302). The database refuses any other change of a locked event, even a
-- direct API call: FT074. The reason (1 to 200 characters, trimmed) goes to the admin log with the
-- change. An event still open changes as before; the rules of #1207 stay (a locked event keeps its
-- lock unless reopened, an event with a result never gets a lock after now(): FT061).

drop function admin_update_event(text, text, timestamptz, timestamptz, boolean);

create function admin_update_event(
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
          or exists (select 1 from event_performances where event_id = v_event)) then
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
