-- Restoring a cancelled final no longer leaves a player two sabotages, and a cancelled final takes
-- no points (#2768, found by the break check of v0.73).

-- Unchanged since #2302, but for the cards that go down again.
create or replace function public.admin_restore_event(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
  v_play league_joker_plays;
begin
  if not is_admin() then
    raise exception 'only an admin can restore an event' using errcode = '42501';
  end if;
  select * into v_event from events where slug = p_slug for update;
  if v_event.id is null then
    raise exception 'unknown event' using errcode = 'FT004';
  end if;
  -- Sent twice, or already restored by another admin.
  if v_event.cancelled_at is null then
    return;
  end if;
  -- A card played again on another event stays there; the others go down again. One by one, in the
  -- order they were put down: a sabotage taken off brings the next one on the same target back to
  -- life, and that one may have been played again too. One that still missed keeps its row.
  for v_play in
    select * from league_joker_plays where event_id = v_event.id order by played_at, user_id
  loop
    delete from league_joker_plays j
    where j.league_id = v_play.league_id and j.user_id = v_play.user_id
      and j.event_id = v_play.event_id
      and (j.returned_at is not null
           or not private.joker_given_back(j.league_id, j.user_id, j.event_id, j.kind))
      and exists (select 1 from league_joker_plays o
                  where o.league_id = j.league_id and o.user_id = j.user_id and o.kind = j.kind
                    and o.event_id <> j.event_id
                    and not private.joker_given_back(o.league_id, o.user_id, o.event_id, o.kind));
  end loop;
  update league_joker_plays set returned_at = null where event_id = v_event.id;
  -- The lock is not touched: a past one stays past.
  update events set status = 'upcoming', cancelled_at = null, cancel_reason = null, cancel_note = null
  where id = v_event.id;
  perform private.log_admin_action('restore_event', v_event.id, '{}'::jsonb);
end $$;

-- Refused on a cancelled final. The event is locked first: a cancellation at the same time waits,
-- or is seen here. `security definer`, as admin_set_performances: an admin has no right to lock a
-- row of `events`.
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
  delete from score_events where event_id = p_event and source = 'prediction';
  insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
  select (l ->> 'user_id')::uuid, v_event.competition_id, p_event, 'prediction',
         (l ->> 'points')::int, 'prediction', coalesce(l -> 'detail', '{}'::jsonb)
  from jsonb_array_elements(p_lines) as l
  where v_event.id is not null;
  perform private.log_admin_action('run_scoring', p_event, p_lines);
end $$;
revoke execute on function public.set_event_scores(uuid, jsonb) from public, anon;
grant execute on function public.set_event_scores(uuid, jsonb) to authenticated;
