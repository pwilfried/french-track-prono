-- A cancelled final can no longer be predicted (#2302, #2383), yet my_season still gave it among the
-- finals of the season: a player who had not predicted it lost the whole day for the badge
-- « Fidèle » (#2767). The finals leave it out, as they leave out the heats; the lines and the
-- predictions of the player do not change.
-- Body as in 20261224220000_ranking_exclusion_reads.sql, as 20261226152380_player_suspensions.sql
-- rewrote it since (private.hidden_from_ranking, #2380), with that condition only.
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
    -- A draft only for an admin (#2145).
    select id, slug from competitions
    where slug = any(p_competitions) and (not is_draft or is_admin())
  ), excluded as materialized (
    select * from private.general_exclusions(array(select id from comps))
  ), sums as (
    -- The only read of every player's lines: one pass, two small groupings (one row per player,
    -- one per event), the points only. A line without an event (a bonus) is not counted, as
    -- before; a player suspended for good stays out from the season of the suspension on (#2380),
    -- but for themselves and an admin.
    select s.user_id, s.event_id, grouping(s.user_id) as by_event, sum(s.points)::int as points
    from score_events s
    join profiles p on p.id = s.user_id
    where s.competition_id in (select id from comps) and s.event_id is not null
      and (p.blocked_at is null or not private.hidden_from_ranking(p.id, s.competition_id)
           or p.id = v_me or is_admin())
      -- Excluded from the general ranking of its season (#2461): out of the others' rank, but
      -- the player still reads their own points.
      and (s.user_id = v_me
           or not exists (select 1 from excluded x
                          where x.user_id = s.user_id and x.competition_id = s.competition_id))
    group by grouping sets ((s.user_id), (s.event_id))
  ), totals as (
    select user_id, points from sums where by_event = 0
  ), ties as (
    -- Perfect podiums and winners found (R9) only break a tie on points: they are counted for the
    -- caller and the players on the same points, not for every line of the season.
    select s.user_id,
           (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int
             as perfect,
           (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
             as winners
    from totals t
    join score_events s on s.user_id = t.user_id
    where t.points = (select points from totals where user_id = v_me)
      and s.competition_id in (select id from comps) and s.event_id is not null
    group by s.user_id
  ), me as (
    select t.points, x.perfect, x.winners
    from totals t join ties x on x.user_id = t.user_id
    where t.user_id = v_me
  ), lines as (
    select s.event_id, s.points, coalesce(s.detail -> 'reasons', '[]'::jsonb) as reasons,
           e.starts_at, e.discipline, e.gender, d.family
    from score_events s
    join events e on e.id = s.event_id
    left join disciplines d on d.name = e.discipline
    where s.user_id = v_me and s.competition_id in (select id from comps)
  ), per_event as (
    select event_id, points from sums where by_event = 1
  ), my_predictions as (
    select p.event_id, p.p1
    from comps c
    join events e on e.competition_id = c.id
    join predictions p on p.event_id = e.id
    where p.user_id = v_me
  )
  select jsonb_build_object(
    'rank', (select 1 + (select count(*) from totals t where t.points > m.points)
               + (select count(*) from ties x where (x.perfect, x.winners) > (m.perfect, m.winners))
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
      where e.round = 'final' and e.cancelled_at is null), '[]'::jsonb),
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
