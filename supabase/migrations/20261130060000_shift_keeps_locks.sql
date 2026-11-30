-- #1282: moving a competition's events (« Décaler aussi les épreuves », #1070) must not reopen an
-- event. An event already locked keeps its lock time; an event with a result never gets a lock
-- after now(). The lock never comes after the start (check lock_at <= starts_at), so an event
-- moved back before its kept lock is locked at its new start.

create or replace function admin_shift_competition_events(p_slug text, p_days integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_moved integer;
begin
  if not is_admin() then
    raise exception 'only an admin can move events' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_slug;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  update events e
  set starts_at = s.new_start,
      lock_at = least(
        case
          when e.lock_at <= now() then e.lock_at
          when exists (select 1 from results r where r.event_id = e.id) then least(s.new_lock, now())
          else s.new_lock
        end,
        s.new_start)
  from (
    select id,
      ((starts_at at time zone 'Europe/Paris') + make_interval(days => p_days)) at time zone 'Europe/Paris' as new_start,
      ((lock_at at time zone 'Europe/Paris') + make_interval(days => p_days)) at time zone 'Europe/Paris' as new_lock
    from events where competition_id = v_competition
  ) s
  where e.id = s.id;
  get diagnostics v_moved = row_count;
  perform private.log_admin_action('edit_competition', null,
    jsonb_build_object('competition', p_slug, 'shifted_days', p_days, 'events', v_moved));
  return v_moved;
end $$;
