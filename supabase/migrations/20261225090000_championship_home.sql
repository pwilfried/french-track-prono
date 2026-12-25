-- #2345 (boards/2098, overviews 11 to 14): the card of the championship games on the home, in one
-- read for the signed-in player, with their own picks, answers and places only.
--
-- Per competition with something that may be shown: a game open and not locked yet, or a result of
-- the last days. The exact 24 hours are decided by src/domain/championship-home.ts; the wider
-- windows here only spare the ranking of every past championship at each visit of the home.
-- Nothing for a visitor or a blocked player.

create function home_championship_games() returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (
    select auth.uid() as id
    where auth.uid() is not null and not private.is_blocked(auth.uid())
  ),
  national as (
    select g.competition_id, me.id as user_id, g.lock_at, g.team_size, c.ends_on,
           (select count(*) from national_team_picks p
            where p.competition_id = g.competition_id and p.user_id = me.id)::int as picked,
           s.published_at as announced_at,
           -- The last day is behind: the points are the final ones.
           c.ends_on between (now() at time zone 'Europe/Paris')::date - 3
                         and (now() at time zone 'Europe/Paris')::date as just_over
    from me
    cross join national_team_games g
    join competitions c on c.id = g.competition_id
    cross join lateral private.open_national_team(c.slug) o
    left join national_team_selections s
      on s.competition_id = g.competition_id and g.lock_at <= now()
     and s.published_at > now() - interval '48 hours'
  ),
  national_ranked as (
    select n.competition_id, t.points, t.rank, t.players
    from national n
    cross join lateral (
      select r.user_id, r.points, rank() over (order by r.points desc)::int as rank,
             count(*) over ()::int as players
      from private.national_team_totals(n.competition_id) r
    ) t
    where (n.announced_at is not null or n.just_over) and n.picked > 0 and t.user_id = n.user_id
      and exists (select 1 from competitions c, private.ranked_national_team(c.slug)
                  where c.id = n.competition_id)
  ),
  national_games as (
    select n.competition_id, jsonb_build_object(
      'lock_at', n.lock_at, 'size', n.team_size, 'picked', n.picked,
      'announcement', case when n.announced_at is not null and r.rank is not null then
        jsonb_build_object(
          'at', n.announced_at, 'rank', r.rank, 'players', r.players,
          'going', (select count(*) from national_team_picks p
                    join national_team_selected d using (competition_id, athlete_id)
                    where p.competition_id = n.competition_id and p.user_id = n.user_id),
          'points', (select coalesce(sum(d.points), 0) from national_team_picks p
                     join national_team_selected d using (competition_id, athlete_id)
                     where p.competition_id = n.competition_id and p.user_id = n.user_id)) end,
      'final', case when n.just_over and r.rank is not null then
        jsonb_build_object('ends_on', n.ends_on, 'points', r.points, 'rank', r.rank,
                           'players', r.players) end
    ) as game
    from national n
    left join national_ranked r on r.competition_id = n.competition_id
    where n.lock_at > now() or r.rank is not null
  ),
  pentathlon as (
    select p.competition_id, me.id as user_id, p.ranked_at,
           pentathlon_lock_at(p.competition_id) as lock_at,
           (select count(*) from bonus_answers a
            join bonus_questions q on q.id = a.question_id
            where q.competition_id = p.competition_id and a.user_id = me.id)::int as answered
    from me
    cross join pentathlons p
    where private.open_pentathlon(p.competition_id)
  ),
  pentathlon_ranked as (
    select n.competition_id, t.points, t.rank, t.players
    from pentathlon n
    cross join lateral (
      select r.user_id, r.points, rank() over (order by r.points desc)::int as rank,
             count(*) over ()::int as players
      from private.pentathlon_totals(n.competition_id) r
    ) t
    where n.ranked_at > now() - interval '48 hours' and n.lock_at <= now()
      and t.user_id = n.user_id
  ),
  pentathlon_games as (
    select n.competition_id, jsonb_build_object(
      'lock_at', n.lock_at, 'answered', n.answered,
      'final', case when r.rank is not null then
        jsonb_build_object('ranked_at', n.ranked_at, 'points', r.points, 'rank', r.rank,
                           'players', r.players) end
    ) as game
    from pentathlon n
    left join pentathlon_ranked r on r.competition_id = n.competition_id
    where n.lock_at > now() or r.rank is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', c.slug, 'name', c.name, 'national_team', n.game, 'pentathlon', p.game
  ) order by c.starts_on, c.slug), '[]'::jsonb)
  from national_games n
  full join pentathlon_games p using (competition_id)
  join competitions c on c.id = competition_id
$$;
revoke execute on function home_championship_games() from public, anon;
grant execute on function home_championship_games() to authenticated;
