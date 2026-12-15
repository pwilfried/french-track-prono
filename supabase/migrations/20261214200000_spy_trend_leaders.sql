-- #1643 (security, break check v0.46): with exact counts per athlete on a small group, the spy
-- still rebuilt a member's podium: with two accomplices whose podiums are known (the counts left
-- are the victim's), or by playing it in two leagues that differ by one member (the difference of
-- the counts is the victim's podium). Besides, the player could read the counts kept in
-- `league_joker_plays.spy_trend` directly (own row).
-- Decision of the owner (14 Dec 2026, docs/decisions/espion.md): the spy shows, at each place,
-- the most picked athlete only, without any count (no number, no range); on a tie for the most
-- picked, nothing for that place. The threshold of 3 other predictions and the card kept in the
-- hand below it (FT075, #1518) stay.

-- The leaders of a trend of `private.spy_trend_now`: at each place, the athlete picked strictly
-- more often than any other (null: « Autre athlète »), as `[{place, athlete}]`; no place on a tie.
-- Never a count.
create function private.spy_leaders(p_trend jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with picks as (
    select (x ->> 'place')::smallint as place, (x ->> 'athlete')::uuid as athlete,
           (x ->> 'picks')::int as picks
    from jsonb_array_elements(p_trend -> 'picks') x
  ),
  ranked as (
    select k.place, k.athlete,
           rank() over (partition by k.place order by k.picks desc) as r,
           count(*) over (partition by k.place, k.picks) as same
    from picks k
  )
  select coalesce(jsonb_agg(jsonb_build_object('place', r.place, 'athlete', r.athlete)
                            order by r.place), '[]'::jsonb)
  from ranked r
  where r.r = 1 and r.same = 1
$$;
revoke execute on function private.spy_leaders(jsonb) from public, anon, authenticated;

-- The spies already played keep their leaders only, the counts go; nothing for a spy played with
-- fewer than 3 other predictions (before 20261214170000).
update league_joker_plays
set spy_trend = case when (spy_trend ->> 'others')::int >= 3 then private.spy_leaders(spy_trend)
                     else '[]'::jsonb end
where kind = 'spy';

-- As in 20261214170000, the spy keeps the leaders only.
create or replace function play_league_joker(p_league uuid, p_event uuid, p_kind text,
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
revoke execute on function play_league_joker(uuid, uuid, text, uuid, numeric) from public, anon;
grant execute on function play_league_joker(uuid, uuid, text, uuid, numeric) to authenticated;

-- The leaders kept when the spy was played: a place and an athlete, no count, no total.
drop function league_spy_trend(uuid, uuid);
create function league_spy_trend(p_league uuid, p_event uuid)
returns table (place smallint, athlete uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_trend jsonb;
begin
  if auth.uid() is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  select j.spy_trend into v_trend from league_joker_plays j
  where j.league_id = p_league and j.user_id = auth.uid()
    and j.event_id = p_event and j.kind = 'spy';
  if v_trend is null then
    raise exception 'no spy played on the event' using errcode = 'FT033';
  end if;
  return query
    select (x ->> 'place')::smallint, (x ->> 'athlete')::uuid
    from jsonb_array_elements(v_trend) x
    order by 1;
end $$;
revoke execute on function league_spy_trend(uuid, uuid) from public, anon;
grant execute on function league_spy_trend(uuid, uuid) to authenticated;
