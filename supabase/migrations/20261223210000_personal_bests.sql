-- Personal bests (#1828): the caller's own finals with their points in the general ranking (league
-- jokers live in their own tables and never count), one row per final. The PB of each discipline is
-- worked out in the app from these rows (src/domain/personal-best.ts), on every read: a final whose
-- points are corrected changes the PB at once, with nothing stored and nothing written by a client.
-- Private: the function reads auth.uid() only, never another player's lines; a draft competition
-- stays out (#2145).

-- One player's lines: no index started with user_id (the others start with the competition or the
-- event), so the read went through every line of every player.
create index if not exists score_events_user_event_idx on score_events (user_id, event_id);

create or replace function public.my_finals()
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'my_finals needs a signed-in player' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'eventId', f.event_id, 'discipline', f.discipline, 'family', f.family,
             'startsAt', f.starts_at, 'competitionEndsOn', f.ends_on, 'place', f.place,
             'points', f.points) order by f.starts_at, f.event_id)
    from (
      select s.event_id, e.discipline, d.family, e.starts_at, c.ends_on,
             coalesce(nullif(btrim(c.city), ''), c.name) as place,
             sum(s.points)::int as points
      from score_events s
      join events e on e.id = s.event_id
      join competitions c on c.id = e.competition_id
      left join disciplines d on d.name = e.discipline
      where s.user_id = v_me and e.round = 'final' and not c.is_draft
      group by s.event_id, e.discipline, d.family, e.starts_at, c.ends_on, c.city, c.name
    ) f
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_finals() from public, anon;
grant execute on function public.my_finals() to authenticated;
