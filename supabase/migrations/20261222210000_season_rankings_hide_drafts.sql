-- A draft competition stays hidden in the season rankings (#2145, found by the break check of
-- v0.60, #1964). my_season, ranking_page and club_ranking are security definer: they read
-- competitions without the row security, so a player who gave the slug of a draft read its
-- finals, the number of players scored and the points per final (and a visitor, through
-- ranking_page and club_ranking, the ranking of its players). Now they keep the published
-- competitions only, but for an admin, as the policies read_published and admin_read_drafts of
-- 20261214160000_draft_competitions.sql.
--
-- The other functions that take competition slugs already filter drafts or are for admins:
-- create_league (not is_draft), turn_on_program_alert (not is_draft), admin_set_manager_rules,
-- admin_manager_scoring_sheet and admin_moment_leagues (is_admin()). evening_ranking is security
-- invoker: the row security already decides.

-- ranking_page and club_ranking read the totals here.
create or replace function private.ranking_totals(p_competitions text[], p_family text)
returns table (user_id uuid, points int, perfect_podiums int, winners_found int)
language sql stable set search_path = public, pg_temp as $$
  select s.user_id, sum(s.points)::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
  from competitions co
  join score_events s on s.competition_id = co.id
  join profiles p on p.id = s.user_id
  where co.slug = any(p_competitions)
    and (not co.is_draft or is_admin())
    and (p.blocked_at is null or p.id = auth.uid() or is_admin())
    and (p_family is null
         or s.user_id in (select a.profile_id from private.family_ranking_animals() a
                          where a.animal = p_family))
  group by s.user_id
$$;
revoke execute on function private.ranking_totals(text[], text) from public, anon, authenticated;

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
  ), sums as (
    -- The only read of every player's lines: one pass, two small groupings (one row per player,
    -- one per event), the points only. A line without an event (a bonus) is not counted, as
    -- before; a blocked player stays out, but for themselves and an admin.
    select s.user_id, s.event_id, grouping(s.user_id) as by_event, sum(s.points)::int as points
    from score_events s
    join profiles p on p.id = s.user_id
    where s.competition_id in (select id from comps) and s.event_id is not null
      and (p.blocked_at is null or p.id = v_me or is_admin())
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
