-- #2161 (security, break check of v0.60.1): frenchtrack_season, frenchtrack_challenge and
-- event_consensus are security definer and read the finals, their FrenchTrack podium, the points
-- and the predicted podiums without the row security, so they showed a draft competition to any
-- signed-in player. They now keep only published competitions (not is_draft), except for an
-- admin, as my_season does since #2145 and frenchtrack_challenges since #1644. Same bodies
-- otherwise; a draft final reads as no challenge and no prediction.

create or replace function frenchtrack_challenge(p_event uuid)
returns table (locked boolean, p1 uuid, p2 uuid, p3 uuid, points int, mine int, scores int[])
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.lock_at <= now(),
           case when e.lock_at <= now() or is_admin() then f.p1 end,
           case when e.lock_at <= now() or is_admin() then f.p2 end,
           case when e.lock_at <= now() or is_admin() then f.p3 end,
           case when e.lock_at <= now() then f.points end,
           case when e.lock_at <= now() and f.points is not null then
             (select s.points from score_events s
              where s.event_id = p_event and s.source = 'prediction' and s.user_id = auth.uid())
           end,
           case when e.lock_at <= now() and f.points is not null then
             array(select s.points from score_events s
                   where s.event_id = p_event and s.source = 'prediction'
                     and not private.is_blocked(s.user_id)
                   order by s.points)
           else '{}'::int[] end
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join competitions c on c.id = e.competition_id
    where f.event_id = p_event
      and (not c.is_draft or is_admin());
end $$;

create or replace function frenchtrack_season(p_year int)
returns table (event_id uuid, frenchtrack_points int, user_id uuid, pseudo text,
               bib_number smallint, bib_color text, points int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, f.points, s.user_id, p.pseudo, p.bib_number, p.bib_color, s.points
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join competitions c on c.id = e.competition_id
    join score_events s on s.event_id = e.id and s.source = 'prediction'
    join profiles p on p.id = s.user_id
    where f.points is not null and e.lock_at <= now()
      and season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
      and (not c.is_draft or is_admin())
      and not private.is_blocked(s.user_id)
    order by e.id, s.user_id;
end $$;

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
    join events e on e.id = pr.event_id
    join competitions c on c.id = e.competition_id
    where pr.event_id = p_event
      and (not c.is_draft or is_admin())
      and (p_league is null or exists (select 1 from league_members m
                                       where m.league_id = p_league and m.user_id = pr.user_id))
    -- Sorted by podium: the order says nothing of who predicted first.
    order by pr.p1, pr.p2, pr.p3;
end $$;
