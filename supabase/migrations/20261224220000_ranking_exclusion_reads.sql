-- #2461 (adversarial check of v0.67, #1921): a player excluded from the general ranking of a season
-- (#1316) only left private.ranking_totals (general, family and club rankings) and the league
-- ranking. Three other reads still added up their points for that season; they leave them out now:
-- - the big moments of the whole game (private.game_totals, so game_top, game_club_top and the
--   podium and club of the season of admin_game_season). The moments already published that name
--   them hide them, as a blocked player (game_moments()), and show them again once the exclusion
--   is undone;
-- - the rank of « Ma saison » (my_season): out of the others' totals; the excluded player still
--   reads their own points and lines (their predictions and points stay, decision of 29 Nov. 2026);
-- - the evening ranking (evening_ranking): out of the evening and of the move in the ranking.
-- Bodies as in their last migration, with the exclusions only.

-- The exclusions from the general ranking that touch the competitions given: (player,
-- competition of the excluded season). season_of runs per competition, never per line of points.
-- Security definer: the table is read by the admin only, and evening_ranking runs with the
-- player's rights; the API does not serve the private schema.
create function private.general_exclusions(p_competitions uuid[])
returns table (user_id uuid, competition_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  with seasons as materialized (
    select c.id, season_of(c.ends_on) as season
    from competitions c where c.id = any(p_competitions)
  )
  select x.user_id, k.id
  from seasons k
  join ranking_exclusions x on x.league_id is null and x.season = k.season
$$;
revoke execute on function private.general_exclusions(uuid[]) from public, anon;
grant execute on function private.general_exclusions(uuid[]) to authenticated;

-- Whether a player is excluded from the general ranking of a season (or, without one, of the
-- season of the day given). For game_moments(); the database only.
create function private.excluded_from_general(p_user uuid, p_season int, p_day date)
returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from ranking_exclusions x
                 where x.user_id = p_user and x.league_id is null
                   and x.season = coalesce(p_season, season_of(p_day)))
$$;
revoke execute on function private.excluded_from_general(uuid, int, date)
  from public, anon, authenticated;

-- As in 20261224030000_game_moments.sql, without the players excluded from the season.
create or replace function private.game_totals(p_competitions uuid[], p_until date, p_family text)
returns table (user_id uuid, points int, perfect_podiums int, winners_found int)
language sql stable security definer set search_path = public, pg_temp as $$
  with excluded as materialized (
    select * from private.general_exclusions(p_competitions)
  )
  select s.user_id, sum(s.points)::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]'))::int,
         (count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]'))::int
  from score_events s
  join events e on e.id = s.event_id
  join profiles p on p.id = s.user_id
  where s.competition_id = any(p_competitions)
    and private.game_day(e.starts_at) <= p_until
    and p.blocked_at is null
    and not exists (select 1 from excluded x
                    where x.user_id = s.user_id and x.competition_id = s.competition_id)
    and (p_family is null
         or s.user_id in (select a.profile_id from private.family_ranking_animals() a
                          where a.animal = p_family))
  group by s.user_id
$$;
revoke execute on function private.game_totals(uuid[], date, text) from public, anon, authenticated;

-- As in 20261222210000_season_rankings_hide_drafts.sql, without the players excluded from the
-- season in the others' rank.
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
    -- before; a blocked player stays out, but for themselves and an admin.
    select s.user_id, s.event_id, grouping(s.user_id) as by_event, sum(s.points)::int as points
    from score_events s
    join profiles p on p.id = s.user_id
    where s.competition_id in (select id from comps) and s.event_id is not null
      and (p.blocked_at is null or p.id = v_me or is_admin())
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

-- As in 20261222170000_evening_ranking.sql, without the players excluded from the season.
create or replace function public.evening_ranking(
  p_competitions text[],
  p_today date,
  p_finals_today boolean default false
)
returns table (
  day             date,
  user_id         uuid,
  pseudo          text,
  bib_number      smallint,
  bib_color       text,
  club_name       text,
  points          int,
  perfect_podiums int,
  winners_found   int,
  rank            int,
  change          int
)
language sql stable set search_path = public, pg_temp as $$
  with excluded as materialized (
    select * from private.general_exclusions(
      array(select id from competitions where slug = any(p_competitions)))
  ), lines as (
    select s.user_id, s.points,
           s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]' as perfect,
           s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]' as winner,
           ((e.starts_at at time zone 'Europe/Paris') - interval '6 hours')::date as day
    from competitions co
    join score_events s on s.competition_id = co.id
    join events e on e.id = s.event_id
    join profiles p on p.id = s.user_id
    where co.slug = any(p_competitions)
      and not exists (select 1 from excluded x
                      where x.user_id = s.user_id and x.competition_id = co.id)
  ), shown as (
    select case when coalesce(p_finals_today, false) then p_today
                else coalesce((select max(l.day) from lines l
                               where l.points > 0 and l.day <= p_today), p_today)
           end as day
  ), totals as (
    select l.user_id,
           count(*) filter (where l.day = sh.day) as day_lines,
           coalesce(sum(l.points) filter (where l.day = sh.day), 0)::int as day_points,
           count(*) filter (where l.day = sh.day and l.perfect)::int as day_perfect,
           count(*) filter (where l.day = sh.day and l.winner)::int as day_winners,
           count(*) filter (where l.day <= sh.day) as up_lines,
           coalesce(sum(l.points) filter (where l.day <= sh.day), 0) as up_points,
           count(*) filter (where l.day <= sh.day and l.perfect) as up_perfect,
           count(*) filter (where l.day <= sh.day and l.winner) as up_winners,
           count(*) filter (where l.day < sh.day) as before_lines,
           coalesce(sum(l.points) filter (where l.day < sh.day), 0) as before_points,
           count(*) filter (where l.day < sh.day and l.perfect) as before_perfect,
           count(*) filter (where l.day < sh.day and l.winner) as before_winners
    from lines l cross join shown sh
    group by l.user_id
  ), up_ranks as (
    select t.user_id,
           rank() over (order by t.up_points desc, t.up_perfect desc, t.up_winners desc) as rank
    from totals t where t.up_lines > 0
  ), before_ranks as (
    select t.user_id,
           rank() over (order by t.before_points desc, t.before_perfect desc,
                        t.before_winners desc) as rank
    from totals t where t.before_lines > 0
  ), tonight as (
    select t.user_id, t.day_points, t.day_perfect, t.day_winners,
           rank() over (order by t.day_points desc, t.day_perfect desc, t.day_winners desc)
             as rank
    from totals t where t.day_lines > 0
  )
  select sh.day, n.user_id, p.pseudo, p.bib_number, p.bib_color, c.name, n.day_points,
         n.day_perfect, n.day_winners, n.rank::int, (b.rank - u.rank)::int
  from tonight n
  cross join shown sh
  join profiles p on p.id = n.user_id
  left join clubs c on c.id = p.club_id
  left join up_ranks u on u.user_id = n.user_id
  left join before_ranks b on b.user_id = n.user_id
  order by n.rank, p.pseudo collate "fr-x-icu", n.user_id
$$;
revoke execute on function public.evening_ranking(text[], date, boolean)
  from public, anon, authenticated;
grant execute on function public.evening_ranking(text[], date, boolean) to authenticated;

-- As in 20261224050000_game_moments_family_consent.sql: a moment of a player excluded from the
-- general ranking of its season is hidden, an excluded runner-up is not named, nor their points,
-- and the podium of the season leaves them out, as a blocked player.
create or replace function game_moments(p_limit int default 40)
returns table (key text, kind text, day date, competition_name text, competition_slug text,
               event_slug text, discipline text, gender text, pseudo text, bib_number int,
               bib_color text, other_pseudo text, club_name text, other_club_name text,
               animal text, data jsonb, is_me boolean, season int, podium jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.key, x.kind, x.day, x.competition_name, x.competition_slug, x.event_slug,
         x.discipline, x.gender, x.pseudo, x.bib_number, x.bib_color, x.other_pseudo, x.club_name,
         x.other_club_name, x.animal,
         case when x.other_hidden then x.data - 'podium' - 'other_points' else x.data - 'podium' end, x.is_me, x.season, x.podium
  from (
    select g.key, g.kind, g.day, g.published_at, c.name as competition_name,
           c.slug as competition_slug, e.slug as event_slug, e.discipline,
           e.gender::text as gender, p.pseudo, p.bib_number::int as bib_number, p.bib_color,
           o.pseudo as other_pseudo, k.name as club_name, ok.name as other_club_name, g.animal,
           g.data, g.season,
           (g.other_user_id is not null and o.id is null)
             or (g.other_club_id is not null and ok.id is null) as other_hidden,
           case g.kind
             when 'club_leader' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_club' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_podium' then exists (
               select 1 from jsonb_array_elements(g.data -> 'podium') s
               where s ->> 'user_id' = auth.uid()::text)
             when 'rare_podium' then exists (
               select 1 from score_events s
               where s.user_id = auth.uid() and s.event_id = g.event_id
                 and s.source = 'prediction'
                 and s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]')
             else coalesce(g.user_id = auth.uid(), false)
           end as is_me,
           case when g.kind = 'season_podium' then (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'pseudo', pp.pseudo, 'bib_number', pp.bib_number, 'bib_color', pp.bib_color,
                      'points', (s.step ->> 'points')::numeric, 'rank', (s.step ->> 'rank')::int,
                      'is_me', pp.id = auth.uid()) order by s.ord), '[]')
             from jsonb_array_elements(g.data -> 'podium') with ordinality as s(step, ord)
             join profiles pp on pp.id = (s.step ->> 'user_id')::uuid and pp.blocked_at is null
                                and not private.excluded_from_general(pp.id, g.season, null))
           end as podium
    from game_moments g
    left join competitions c on c.id = g.competition_id
    left join events e on e.id = g.event_id
    left join profiles p on p.id = g.user_id
    left join profiles o on o.id = g.other_user_id and o.blocked_at is null
      and not private.excluded_from_general(o.id, g.season, c.ends_on)
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = o.id and a.animal = g.animal))
    left join clubs k on k.id = g.club_id
    left join clubs ok on ok.id = g.other_club_id and ok.validated
    where auth.uid() is not null
      and (g.competition_id is null or not c.is_draft)
      and (g.user_id is null
           or (p.blocked_at is null and not private.excluded_from_general(p.id, g.season, c.ends_on)))
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = g.user_id and a.animal = g.animal))
      and (g.club_id is null or k.validated)
  ) x
  where x.podium is null or jsonb_array_length(x.podium) > 0
  order by x.day desc, x.published_at desc, x.key
  limit least(greatest(coalesce(p_limit, 40), 1), 100)
$$;
revoke execute on function game_moments(int) from public, anon;
grant execute on function game_moments(int) to authenticated;
