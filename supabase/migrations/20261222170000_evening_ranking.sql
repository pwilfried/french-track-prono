-- « Ce soir » for all players added up in the database (#1953). The page read every score line of
-- the season (one per player and per final) through PostgREST, which cuts each answer at 1 000
-- lines (max_rows): past that, points, ranks and moves were wrong without a word. Now one line per
-- player of the evening shown.
--
-- The day shown (`day`, YYYY-MM-DD, Paris time, the night up to 6 am belongs to the evening before):
-- p_today when finals are scheduled today (p_finals_today), else the last competition day up to
-- p_today with points, else p_today. The players with a line on that day are ranked on its points
-- (R9: points, then perfect podiums, then winners found; ties listed by pseudo). `change`: places
-- won over the evening in the ranking of all the lines up to that day, compared with the one before
-- it; null for a player not ranked before. As the domain (src/domain/ranking.ts, tonightOf).
--
-- Security invoker: the row security of score_events and profiles decides what the player reads,
-- as the reads it replaces (a blocked player stays out, but for themselves and an admin; a club
-- not validated shows to the player who typed it only).
create function public.evening_ranking(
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
  with lines as (
    select s.user_id, s.points,
           s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]' as perfect,
           s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]' as winner,
           ((e.starts_at at time zone 'Europe/Paris') - interval '6 hours')::date as day
    from competitions co
    join score_events s on s.competition_id = co.id
    join events e on e.id = s.event_id
    join profiles p on p.id = s.user_id
    where co.slug = any(p_competitions)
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
