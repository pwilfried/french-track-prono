-- Editing an event's time no longer reopens its predictions (#1207). Before, admin_update_event
-- wrote the lock it was given: correcting the time of a locked final, or of one whose result was
-- entered early (#1063), moved its lock back into the future.
--
-- Now:
-- - an event already locked keeps its lock time (moved earlier only if the new start comes before
--   it), unless the admin reopens it on purpose (p_reopen, « Rouvrir les pronos »), logged as a
--   `reopen_event` line with the lock time it had;
-- - an event with a result (official podium or results sheet) never gets a lock after now():
--   FT061.

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event'));

drop function admin_update_event(text, text, timestamptz, timestamptz);

create function admin_update_event(
  p_slug text, p_round text, p_starts_at timestamptz, p_lock_at timestamptz,
  p_reopen boolean default false
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_round text;
  v_lock timestamptz;
  v_new_lock timestamptz;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an event' using errcode = '42501';
  end if;
  select id, round, lock_at into v_event, v_round, v_lock from events where slug = p_slug for update;
  if v_event is null then
    raise exception 'unknown event' using errcode = 'FT004';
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
    jsonb_build_object('event', p_slug, 'round', p_round, 'starts_at', p_starts_at,
                       'lock_at', v_new_lock));
  if v_lock <= now() and v_new_lock > now() then
    perform private.log_admin_action('reopen_event', v_event, jsonb_build_object('lock_at', v_lock));
  end if;
end $$;

revoke execute on function admin_update_event(text, text, timestamptz, timestamptz, boolean)
  from public, anon;
grant execute on function admin_update_event(text, text, timestamptz, timestamptz, boolean)
  to authenticated;
