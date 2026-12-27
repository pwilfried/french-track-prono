-- A card played while a cancelled final is restored no longer leaves two sabotages, and a cancelled
-- final takes no points of FrenchTrack either (#2784, found by the break check of v0.73.1).
--
-- The restoration takes one lock for everybody, not one per player: a final may carry the cards of
-- thousands of them, and Postgres keeps room for a few thousand locks only. Players share it, so
-- they never wait for each other.

-- Unchanged since 20261214200000, but for the two locks.
create or replace function public.play_league_joker(p_league uuid, p_event uuid, p_kind text,
                                                    p_target uuid default null, p_mark numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_on_event text;
  v_target uuid;
  v_mark numeric;
  v_mine bigint;
  v_trend jsonb;
begin
  if v_uid is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  -- One card of a hand at a time, and never during the restoration of a final: what is read below is
  -- what the one before committed.
  perform pg_advisory_xact_lock_shared(hashtext('restore_event'));
  perform pg_advisory_xact_lock(hashtextextended('joker_hand:' || p_league || ':' || v_uid, 0));
  if not private.event_open(p_event) then
    raise exception 'the event is locked' using errcode = 'FT043';
  end if;
  if not exists (select 1 from league_jokers where league_id = p_league and kind = p_kind)
     or exists (select 1 from league_joker_plays
                where league_id = p_league and user_id = v_uid and kind = p_kind
                  and event_id <> p_event
                  and not private.joker_given_back(league_id, user_id, event_id, kind)) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  if not private.league_counts_event(p_league, p_event)
     or not exists (select 1 from league_predictions
                    where league_id = p_league and user_id = v_uid and event_id = p_event) then
    raise exception 'the prediction is not in the league' using errcode = 'FT047';
  end if;
  if p_kind = 'sabotage' then
    if p_target is null or p_target = v_uid
       or not exists (select 1 from league_members where league_id = p_league and user_id = p_target) then
      raise exception 'a sabotage needs another member of the league' using errcode = 'FT048';
    end if;
  elsif p_target is not null then
    raise exception 'only a sabotage has a target' using errcode = 'FT048';
  end if;
  if p_kind = 'mirror' then
    select points into v_mine from private.league_member_points(p_league) where user_id = v_uid;
    if (select count(*) from private.league_member_points(p_league)
        where user_id <> v_uid and points > coalesce(v_mine, 0)) < 3 then
      raise exception 'the mirror is for the members outside the top 3' using errcode = 'FT049';
    end if;
  end if;
  if p_kind = 'chrono' then
    if p_mark is null or not mark_in_range(p_event, p_mark) then
      raise exception 'a chrono needs a plausible mark of the discipline' using errcode = 'FT055';
    end if;
  elsif p_mark is not null then
    raise exception 'only a chrono has a mark' using errcode = 'FT055';
  end if;
  if p_kind = 'cocorico' and not private.cocorico_allowed(p_event) then
    raise exception 'the cocorico is greyed on this event' using errcode = 'FT056';
  end if;
  select kind, target_id, mark into v_on_event, v_target, v_mark from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  -- Played again, the same card changes nothing: the spy keeps its snapshot.
  if v_on_event = p_kind and v_target is not distinct from p_target
     and v_mark is not distinct from p_mark then
    return;
  end if;
  if v_on_event = 'spy' then
    raise exception 'the spy is spent' using errcode = 'FT046';
  end if;
  if p_kind = 'spy' then
    v_trend := private.spy_trend_now(p_league, v_uid, p_event);
    if (v_trend ->> 'others')::int < 3 then
      raise exception 'the spy needs 3 other predictions in the league' using errcode = 'FT075';
    end if;
    v_trend := private.spy_leaders(v_trend);
  end if;
  delete from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, mark, spy_trend)
  values (p_league, v_uid, p_event, p_kind, p_target, p_mark, v_trend);
end $$;

-- Unchanged since #2768, but for the lock.
create or replace function public.admin_restore_event(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_event events;
  v_play league_joker_plays;
begin
  if not is_admin() then
    raise exception 'only an admin can restore an event' using errcode = '42501';
  end if;
  -- The cards being played end first, the next ones wait. Taken before the event, as
  -- play_league_joker does: the other way round, the two could wait for each other.
  perform pg_advisory_xact_lock(hashtext('restore_event'));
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

-- Refused on a cancelled final, the event locked first, as set_event_scores (#2768).
create or replace function public.admin_set_frenchtrack_points(p_event uuid, p_points int)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_cancelled_at timestamptz;
begin
  if not is_admin() then
    raise exception 'only an admin computes points' using errcode = '42501';
  end if;
  select cancelled_at into v_cancelled_at from events where id = p_event for key share;
  if v_cancelled_at is not null then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  update frenchtrack_picks
    set points = p_points, scored_at = coalesce(scored_at, now())
    where event_id = p_event;
end $$;

-- The rights do not change; written again, as every function of the database.
revoke execute on function public.play_league_joker(uuid, uuid, text, uuid, numeric) from public, anon;
grant execute on function public.play_league_joker(uuid, uuid, text, uuid, numeric) to authenticated;
revoke execute on function public.admin_restore_event(text) from public, anon;
grant execute on function public.admin_restore_event(text) to authenticated;
revoke execute on function public.admin_set_frenchtrack_points(uuid, int) from public, anon;
grant execute on function public.admin_set_frenchtrack_points(uuid, int) to authenticated;
