-- #2970: an account deleted between the reading of the predictions and the writing of the points
-- refused the points of everyone (foreign key to `profiles`). Its line is now left out, as
-- admin_set_manager_scores() already does (#2954).
-- As in force (20261227162768), plus the lock on the players and the join. The players are locked
-- before their old points are removed: a deletion locks the profile, then its points, and the other
-- order would be a deadlock.
create or replace function public.set_event_scores(p_event uuid, p_lines jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
begin
  if not is_admin() then
    raise exception 'only an admin can compute points' using errcode = '42501';
  end if;
  select * into v_event from events where id = p_event for key share;
  if v_event.cancelled_at is not null then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  -- An account being deleted waits, or is seen as gone.
  perform 1 from profiles
  where id in (select (l ->> 'user_id')::uuid from jsonb_array_elements(p_lines) l)
  order by id for key share;
  delete from score_events where event_id = p_event and source = 'prediction';
  insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
  select p.id, v_event.competition_id, p_event, 'prediction',
         (l ->> 'points')::int, 'prediction', coalesce(l -> 'detail', '{}'::jsonb)
  from jsonb_array_elements(p_lines) as l
  join profiles p on p.id = (l ->> 'user_id')::uuid
  where v_event.id is not null;
  perform private.log_admin_action('run_scoring', p_event, p_lines);
end $$;
revoke execute on function public.set_event_scores(uuid, jsonb) from public, anon;
grant execute on function public.set_event_scores(uuid, jsonb) to authenticated;
