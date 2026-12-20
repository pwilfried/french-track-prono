-- my_season timed out on the pre-production database (#1997: `canceling statement due to statement
-- timeout`, 12:07 UTC on 20 Dec. 2026, the Badges tab of the profile « momentanément indisponible »).
-- The `lines` CTE joined every score line of the season to its event and discipline, was used four
-- times (so materialized, and spilled to disk: 254 000 buffers and 3 400 temp pages read for 84 000
-- lines), and only the caller's own lines and one sum per event need the event. Now the totals and
-- the sum per event are read from score_events alone, and the event is joined for the caller's
-- lines and for one row per event. Same result, byte for byte (compared on the local volume load).
-- Security definer now (it was invoker): the row security of score_events called private.is_blocked
-- once per line (3 buffers each, 254 000 for the season: most of the cost). The same rule is a join
-- on profiles, as private.ranking_totals: a blocked player stays out of the totals, but for
-- themselves and an admin. The caller's own lines and predictions are read by auth.uid() only.
create or replace function public.my_season(p_competitions text[])
returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid();
  v_season jsonb;
begin
  if v_me is null then
    raise exception 'my_season needs a signed-in player' using errcode = '42501';
  end if;

  with comps as (
    select id, slug from competitions where slug = any(p_competitions)
  ), scored as (
    -- The only read of every player's lines (the row security of score_events runs once per line):
    -- one row per player and event, without the event, the discipline or the detail. A line
    -- without an event (a bonus) is not counted, as before.
    select s.user_id, s.event_id, sum(s.points)::int as points,
           (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int
             as perfect,
           (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
             as winners
    from score_events s
    join profiles p on p.id = s.user_id
    where s.competition_id in (select id from comps) and s.event_id is not null
      and (p.blocked_at is null or p.id = v_me or is_admin())
    group by s.user_id, s.event_id
  ), totals as (
    select user_id, sum(points)::int as points, sum(perfect)::int as perfect,
           sum(winners)::int as winners
    from scored
    group by user_id
  ), me as (
    select * from totals where user_id = v_me
  ), lines as (
    select s.event_id, s.points, coalesce(s.detail -> 'reasons', '[]'::jsonb) as reasons,
           e.starts_at, e.discipline, e.gender, d.family
    from score_events s
    join events e on e.id = s.event_id
    left join disciplines d on d.name = e.discipline
    where s.user_id = v_me and s.competition_id in (select id from comps)
  ), per_event as (
    select event_id, sum(points)::int as points from scored group by event_id
  ), my_predictions as (
    select p.event_id, p.p1
    from comps c
    join events e on e.competition_id = c.id
    join predictions p on p.event_id = e.id
    where p.user_id = v_me
  )
  select jsonb_build_object(
    'rank', (select 1 + (select count(*) from totals t
                         where (t.points, t.perfect, t.winners) > (m.points, m.perfect, m.winners))
             from me m),
    'players', (select count(*) from totals),
    'points', coalesce((select points from me), 0),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'eventId', l.event_id, 'eventStartsAt', l.starts_at, 'points', l.points,
               'reasons', l.reasons, 'discipline', l.discipline, 'gender', l.gender,
               'family', l.family) order by l.starts_at, l.event_id)
      from lines l), '[]'::jsonb),
    'computedEvents', coalesce((
      select jsonb_agg(jsonb_build_object('eventId', x.event_id, 'startsAt', e.starts_at,
                                          'points', x.points) order by e.starts_at, x.event_id)
      from per_event x join events e on e.id = x.event_id), '[]'::jsonb),
    'finals', coalesce((
      select jsonb_agg(jsonb_build_object('eventId', e.id, 'startsAt', e.starts_at,
                                          'competitionSlug', c.slug) order by e.starts_at, e.id)
      from comps c join events e on e.competition_id = c.id
      where e.round = 'final'), '[]'::jsonb),
    'predictedEventIds', coalesce((
      select jsonb_agg(event_id order by event_id) from my_predictions), '[]'::jsonb),
    'frenchWinnerEventIds', coalesce((
      select jsonb_agg(l.event_id order by l.event_id)
      from lines l
      join my_predictions p on p.event_id = l.event_id
      join athletes a on a.id = p.p1
      where l.reasons @> '[{"kind": "exact", "slot": 1}]'
        and a.country_code = 'FRA'), '[]'::jsonb)
  ) into v_season;

  return v_season;
end;
$$;
revoke execute on function public.my_season(text[]) from public, anon;
grant execute on function public.my_season(text[]) to authenticated;
