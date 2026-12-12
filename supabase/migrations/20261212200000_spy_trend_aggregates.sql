-- #1493 (security): the spy gave every podium of the league's members before the lock, one row
-- per prediction. It now gets only aggregates, from its own function: for each place, the
-- athletes picked and how many times, and how many predictions there are. `event_consensus` goes
-- back to #680: nothing before the lock, spy or not.
-- Error codes: 42501 not signed in or not a member of the league, FT033 no spy played there.

create or replace function event_consensus(p_event uuid, p_league uuid default null)
returns table (p1 uuid, p2 uuid, p3 uuid, mine boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from events e where e.id = p_event and e.lock_at <= now()) then
    raise exception 'event not locked' using errcode = 'FT033';
  end if;
  if p_league is not null and not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  return query
    select pr.p1, pr.p2, pr.p3, pr.user_id = auth.uid()
    from predictions pr
    where pr.event_id = p_event
      and (p_league is null or exists (select 1 from league_members m
                                       where m.league_id = p_league and m.user_id = pr.user_id))
    -- Sorted by podium: the order says nothing of who predicted first.
    order by pr.p1, pr.p2, pr.p3;
end $$;

-- The trend of the league's members on the event, for the player who played the spy there: one
-- row per place and athlete picked (null: « Autre athlète »), how many picked it, whether the
-- caller did, and how many predictions there are. Never a podium.
create function league_spy_trend(p_league uuid, p_event uuid)
returns table (place smallint, athlete uuid, picks int, mine boolean, total int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  if not exists (select 1 from league_joker_plays j
                 where j.league_id = p_league and j.user_id = auth.uid()
                   and j.event_id = p_event and j.kind = 'spy') then
    raise exception 'no spy played on the event' using errcode = 'FT033';
  end if;
  return query
    with podiums as (
      select pr.p1, pr.p2, pr.p3, pr.user_id = auth.uid() as mine
      from predictions pr
      where pr.event_id = p_event
        and exists (select 1 from league_members m
                    where m.league_id = p_league and m.user_id = pr.user_id)
    ),
    picks as (
      select 1::smallint as place, p.p1 as athlete, p.mine from podiums p
      union all select 2::smallint, p.p2, p.mine from podiums p
      union all select 3::smallint, p.p3, p.mine from podiums p
    )
    select k.place, k.athlete, count(*)::int, bool_or(k.mine),
           (select count(*)::int from podiums)
    from picks k
    group by k.place, k.athlete
    order by k.place, k.athlete;
end $$;
revoke execute on function league_spy_trend(uuid, uuid) from public, anon;
grant execute on function league_spy_trend(uuid, uuid) to authenticated;
