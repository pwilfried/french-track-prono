-- #1518 (security, break check v0.43): `league_spy_trend` read the trend live, as often as the
-- spy wanted until the lock. Comparing two readings gave the podium of the member who had just
-- predicted (or the old and new podium of a member who changed theirs), and in a league where a
-- single other member had predicted, the counts were that member's podium.
-- Decision of the owner (14 Dec 2026): both fixes together.
-- - Snapshot: the trend is computed once, when the spy is played, and kept in
--   `league_joker_plays.spy_trend`; `league_spy_trend` only reads it back, never recomputes.
-- - Threshold of 3: the spy is refused (FT075) while fewer than 3 other members of the league have
--   predicted the event, before it is spent: the card stays in the hand, to be played later.
-- Error codes, besides those of 20261129160000: FT075 the spy before 3 other members predicted.

-- The trend of the league's members on the event, as `p_user` would see it now: how many
-- predictions (`total`), how many of them are not `p_user`'s (`others`), and for each place and
-- athlete picked (null: « Autre athlète ») how many picked it and whether `p_user` did. Never a
-- podium. Server side only: called when the spy is played.
create function private.spy_trend_now(p_league uuid, p_user uuid, p_event uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with podiums as (
    select pr.p1, pr.p2, pr.p3, pr.user_id = p_user as mine
    from predictions pr
    where pr.event_id = p_event
      and exists (select 1 from league_members m
                  where m.league_id = p_league and m.user_id = pr.user_id)
  ),
  picks as (
    select 1 as place, p.p1 as athlete, p.mine from podiums p
    union all select 2, p.p2, p.mine from podiums p
    union all select 3, p.p3, p.mine from podiums p
  ),
  counted as (
    select k.place, k.athlete, count(*)::int as picks, bool_or(k.mine) as mine
    from picks k group by k.place, k.athlete
  )
  select jsonb_build_object(
    'total', (select count(*)::int from podiums),
    'others', (select count(*)::int from podiums where not mine),
    'picks', coalesce((select jsonb_agg(jsonb_build_object('place', c.place, 'athlete', c.athlete,
                                                           'picks', c.picks, 'mine', c.mine)
                                        order by c.place, c.athlete)
                       from counted c), '[]'::jsonb))
$$;
revoke execute on function private.spy_trend_now(uuid, uuid, uuid)
  from public, anon, authenticated;

-- The snapshot of a spy, only on a spy. The spies already played keep the trend of now.
alter table league_joker_plays add column spy_trend jsonb;
update league_joker_plays
set spy_trend = private.spy_trend_now(league_id, user_id, event_id)
where kind = 'spy';
alter table league_joker_plays
  add constraint league_joker_plays_spy_trend_check check ((kind = 'spy') = (spy_trend is not null));

-- As in 20261129160000, plus the spy: refused below 3 other predictions of members, and its trend
-- kept when it is played.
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
  end if;
  delete from league_joker_plays
  where league_id = p_league and user_id = v_uid and event_id = p_event;
  insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, mark, spy_trend)
  values (p_league, v_uid, p_event, p_kind, p_target, p_mark, v_trend);
end $$;
revoke execute on function play_league_joker(uuid, uuid, text, uuid, numeric) from public, anon;
grant execute on function play_league_joker(uuid, uuid, text, uuid, numeric) to authenticated;

-- The trend kept when the spy was played, read back as it was (same rows as 20261212200000):
-- nothing when fewer than 3 other members had predicted (a spy played before this migration).
create or replace function league_spy_trend(p_league uuid, p_event uuid)
returns table (place smallint, athlete uuid, picks int, mine boolean, total int)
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
  if (v_trend ->> 'others')::int < 3 then
    return;
  end if;
  return query
    select (x ->> 'place')::smallint, (x ->> 'athlete')::uuid, (x ->> 'picks')::int,
           (x ->> 'mine')::boolean, (v_trend ->> 'total')::int
    from jsonb_array_elements(v_trend -> 'picks') x
    order by 1, 2;
end $$;
revoke execute on function league_spy_trend(uuid, uuid) from public, anon;
grant execute on function league_spy_trend(uuid, uuid) to authenticated;
