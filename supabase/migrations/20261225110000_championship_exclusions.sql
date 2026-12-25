-- #2504 (adversarial check of v0.68, #2347): a player excluded from the general ranking of a season
-- (#1316) was still ranked in the pentathlon and « Ma sélection » of that season, and won their
-- trophy. As in 20261224220000_ranking_exclusion_reads.sql (#2461):
-- - an exclusion from the general ranking also counts for the two championship games of the season:
--   both totals leave the player out, so do the rankings, the leagues of « Ma sélection », the home
--   and the winners of the trophies;
-- - an exclusion from a league takes the player out of the « Ma sélection » ranking of that league
--   only.
-- The player keeps their answers, picks and points. Bodies as in their last migration, with the
-- exclusions only.

-- The players excluded from a league's ranking for the season of a competition.
create function private.league_exclusions(p_competition uuid)
returns table (league_id uuid, user_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.league_id, x.user_id
  from ranking_exclusions x
  where x.league_id is not null
    and x.season = (select season_of(c.ends_on) from competitions c where c.id = p_competition)
$$;
revoke execute on function private.league_exclusions(uuid) from public, anon, authenticated;

-- As in 20261225040000_pentathlon_ranking.sql.
create or replace function private.pentathlon_totals(p_competition uuid)
returns table (user_id uuid, points int)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(sum(a.points_awarded), 0)::int
  from bonus_answers a
  join bonus_questions q on q.id = a.question_id
  join profiles p on p.id = a.user_id
  where q.competition_id = p_competition and p.blocked_at is null
    and not exists (select 1 from private.general_exclusions(array[p_competition]) x
                    where x.user_id = a.user_id)
  group by a.user_id
$$;
revoke execute on function private.pentathlon_totals(uuid) from public, anon, authenticated;

-- As in 20261225080000_national_team_ranking.sql.
create or replace function private.national_team_totals(p_competition uuid)
returns table (user_id uuid, points int)
language sql stable security definer set search_path = public as $$
  with given as (
    select s.athlete_id, s.points from national_team_selected s
    where s.competition_id = p_competition
    union all
    select f.athlete_id, g.final_points[f.place]
    from national_team_games g cross join lateral private.national_team_finals(g.competition_id) f
    where g.competition_id = p_competition and not f.team
  ),
  worth as (select g.athlete_id, sum(g.points) as points from given g group by g.athlete_id)
  select p.user_id, coalesce(sum(w.points), 0)::int
  from national_team_picks p
  join profiles u on u.id = p.user_id
  left join worth w on w.athlete_id = p.athlete_id
  where p.competition_id = p_competition and u.blocked_at is null
    and not exists (select 1 from private.general_exclusions(array[p_competition]) x
                    where x.user_id = p.user_id)
  group by p.user_id
$$;
revoke execute on function private.national_team_totals(uuid) from public, anon, authenticated;

-- As in 20261225080000_national_team_ranking.sql, a league without its excluded players.
create or replace function national_team_ranking(
  p_slug text, p_league uuid default null, p_offset int default 0, p_limit int default 50
) returns table (line_no int, rank int, pseudo text, bib_number smallint, bib_color text, points int,
                 is_me boolean, players int, player_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_from bigint := greatest(coalesce(p_offset, 0), 0);
begin
  if v_user is null or (p_league is not null and not is_league_member(p_league)) then
    raise exception 'only a member reads the ranking of a league' using errcode = '42501';
  end if;
  return query
  with game as materialized (
    select g.competition_id from private.ranked_national_team(p_slug) g
  ),
  excluded as materialized (
    select x.user_id from game g cross join lateral private.league_exclusions(g.competition_id) x
    where x.league_id = p_league
  ),
  ranked as (
    select t.user_id, t.points, p.pseudo, p.bib_number, p.bib_color,
           rank() over (order by t.points desc) as rank,
           row_number() over (order by t.points desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players
    from game g
    cross join lateral private.national_team_totals(g.competition_id) t
    join profiles p on p.id = t.user_id
    where p_league is null
       or (exists (select 1 from league_members m
                   where m.league_id = p_league and m.user_id = t.user_id)
           and not exists (select 1 from excluded x where x.user_id = t.user_id))
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.points,
         r.user_id = v_user, r.players::int, case when p_league is not null then r.user_id end
  from ranked r
  where (r.line_no > v_from
         and r.line_no <= v_from + least(greatest(coalesce(p_limit, 50), 0), 1000))
     or r.user_id = v_user
  order by r.line_no;
end $$;
revoke execute on function national_team_ranking(text, uuid, int, int) from public, anon;
grant execute on function national_team_ranking(text, uuid, int, int) to authenticated;

-- As in 20261225080000_national_team_ranking.sql, each league without its excluded players.
create or replace function national_team_leagues(p_slug text)
returns table (league_id uuid, name text, rank int, players int)
language sql stable security definer set search_path = public as $$
  with game as materialized (
    select g.competition_id from private.ranked_national_team(p_slug) g
  ),
  totals as materialized (
    select t.user_id, t.points
    from game g cross join lateral private.national_team_totals(g.competition_id) t
  ),
  excluded as materialized (
    select x.league_id, x.user_id
    from game g cross join lateral private.league_exclusions(g.competition_id) x
  ),
  mine as (
    select l.id, l.name from league_members m join leagues l on l.id = m.league_id
    where m.user_id = auth.uid()
  ),
  ranked as (
    select m.league_id, m.user_id,
           rank() over (partition by m.league_id order by t.points desc) as rank,
           count(*) over (partition by m.league_id) as players
    from mine join league_members m on m.league_id = mine.id join totals t on t.user_id = m.user_id
    where not exists (select 1 from excluded x
                      where x.league_id = m.league_id and x.user_id = m.user_id)
  )
  select mine.id, mine.name,
         (select r.rank::int from ranked r where r.league_id = mine.id and r.user_id = auth.uid()),
         coalesce((select max(r.players)::int from ranked r where r.league_id = mine.id), 0)
  from mine
  where exists (select 1 from game)
  order by mine.name collate "fr-x-icu", mine.id
$$;
revoke execute on function national_team_leagues(text) from public, anon;
grant execute on function national_team_leagues(text) to authenticated;
