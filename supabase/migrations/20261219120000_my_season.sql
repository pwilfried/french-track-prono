-- The season of the profile in one call (#1853): /profil read, for every competition of the
-- season, its whole ranking, the player's predictions and its events, so about six requests per
-- competition. my_season returns what the profile needs for the caller only, whatever the number
-- of competitions:
--   rank, players, points   the general ranking of those competitions (R9: points, then perfect
--                           podiums, then winners found; players still equal share a rank);
--   lines                   the caller's own score lines, with their event;
--   computedEvents          every computed event and the sum of all players' points on it (the
--                           average curve, #1279), never a line of another player;
--   finals                  the finals of those competitions (the « every event of a day » badge);
--   predictedEventIds       the events the caller predicted, never a podium;
--   frenchWinnerEventIds    the events where the caller's winner was right and is French.
-- Security invoker: the row security of score_events (a blocked player stays out of the others'
-- rankings) and predictions applies as for the queries it replaces; the predictions read are the
-- caller's own (auth.uid()), never another player's.
create function public.my_season(p_competitions text[])
returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_me uuid := auth.uid();
  v_season jsonb;
begin
  if v_me is null then
    raise exception 'my_season needs a signed-in player' using errcode = '42501';
  end if;

  with comps as (
    select id, slug from competitions where slug = any(p_competitions)
  ), lines as (
    select s.user_id, s.event_id, s.points, coalesce(s.detail -> 'reasons', '[]'::jsonb) as reasons,
           e.starts_at, e.discipline, e.gender, d.family
    from comps c
    join score_events s on s.competition_id = c.id
    join events e on e.id = s.event_id
    left join disciplines d on d.name = e.discipline
  ), totals as (
    select user_id, sum(points)::int as points,
           (count(*) filter (where reasons @> '[{"kind": "perfect_podium"}]'))::int as perfect,
           (count(*) filter (where reasons @> '[{"kind": "exact", "slot": 1}]'))::int as winners
    from lines
    group by user_id
  ), me as (
    select * from totals where user_id = v_me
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
      from lines l where l.user_id = v_me), '[]'::jsonb),
    'computedEvents', coalesce((
      select jsonb_agg(jsonb_build_object('eventId', x.event_id, 'startsAt', x.starts_at,
                                          'points', x.points) order by x.starts_at, x.event_id)
      from (select event_id, min(starts_at) as starts_at, sum(points)::int as points
            from lines group by event_id) x), '[]'::jsonb),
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
      where l.user_id = v_me
        and l.reasons @> '[{"kind": "exact", "slot": 1}]'
        and a.country_code = 'FRA'), '[]'::jsonb)
  ) into v_season;

  return v_season;
end;
$$;
revoke execute on function public.my_season(text[]) from public, anon;
grant execute on function public.my_season(text[]) to authenticated;
