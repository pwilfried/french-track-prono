-- « Ma sélection » at the championship (#2344, boards/2098 overviews 4, 6, 9 and 10): the points of
-- the individual finals, the ranking of every player or of a league, the team of a league mate and
-- the trophy of the winner.
--
-- - The points of the finals are computed when read, from the results sheets (event_performances,
--   the places after the podium included) and the scale of the game: a result entered or corrected
--   changes everything at once. Same rules as src/domain/national-team-finals.ts. Tied athletes
--   share their place, so its points; relay teams give none.
-- - A ranking of its own: nothing is written in score_events, so neither the general ranking nor
--   the leagues move. A blocked player is not in it, even for themselves; a deleted one has no pick
--   left (cascade).
-- - The ranking of every player gives a pseudo, points and a place. The ranking of a league, and the
--   team of one of its members, are for its members present only, checked here.
-- - The trophy `national_team` is drawn with the others (src/domain/trophies.ts) once the
--   championship is over. As for `pentathlon`, `league_id` and `league_name` hold the championship.
--
-- Error code: 42501 not signed in, or not a member of the league.

alter table trophies drop constraint trophies_kind_check;
alter table trophies add constraint trophies_kind_check
  check (kind in ('general', 'league', 'manager', 'pentathlon', 'national_team', 'chrono', 'record',
                  'witness'));
alter table trophies drop constraint trophies_check;
alter table trophies add constraint trophies_check
  check ((kind in ('general', 'league', 'manager', 'pentathlon', 'national_team'))
         = (metal is not null));
alter table trophy_news drop constraint trophy_news_kind_check;
alter table trophy_news add constraint trophy_news_kind_check
  check (kind in ('general', 'league', 'manager', 'pentathlon', 'national_team', 'chrono', 'record',
                  'witness'));

-- The French athletes, and relay teams, in the first eight of each final of a competition.
create function private.national_team_finals(p_competition uuid)
returns table (athlete_id uuid, name text, event text, family text, place int, team boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.name, e.discipline, d.family::text, r.place, a.kind <> 'athlete'
  from events e
  join event_performances r on r.event_id = e.id
  join athletes a on a.id = r.athlete_id
  left join disciplines d on d.name = e.discipline
  where e.competition_id = p_competition and e.round = 'final'
    and r.status = 'ok' and r.place between 1 and 8 and a.country_code = 'FRA'
$$;
revoke execute on function private.national_team_finals(uuid) from public, anon, authenticated;

-- The game of a competition once its players have something to be ranked on: locked, and the real
-- selection published or a French athlete placed in a final. No row otherwise.
create function private.ranked_national_team(p_slug text) returns setof national_team_games
language sql stable security definer set search_path = public as $$
  select g.* from private.open_national_team(p_slug) g
  where g.lock_at <= now()
    and (exists (select 1 from national_team_selections s where s.competition_id = g.competition_id)
         or exists (select 1 from private.national_team_finals(g.competition_id) f where not f.team))
$$;
revoke execute on function private.ranked_national_team(text) from public, anon, authenticated;

-- The points of each player who picked one athlete at least, without the blocked ones.
create function private.national_team_totals(p_competition uuid)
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
  group by p.user_id
$$;
revoke execute on function private.national_team_totals(uuid) from public, anon, authenticated;

-- The players tied first, with points.
create function private.national_team_winners(p_competition uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(w.user_id order by w.user_id), '[]'::jsonb)
  from (select t.user_id, t.points, rank() over (order by t.points desc) as rank
        from private.national_team_totals(p_competition) t) w
  where w.rank = 1 and w.points > 0
$$;
revoke execute on function private.national_team_winners(uuid) from public, anon, authenticated;

-- The first p_limit players after p_offset (1,000 at most), plus the caller's line; of a league,
-- places counted between its members present. `player_id` is given in a league only, whose members
-- know each other: it opens a team (national_team_of). `line_no` orders the lines (ties listed by
-- pseudo); `players` counts every player ranked.
create function national_team_ranking(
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
  with ranked as (
    select t.user_id, t.points, p.pseudo, p.bib_number, p.bib_color,
           rank() over (order by t.points desc) as rank,
           row_number() over (order by t.points desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players
    from private.ranked_national_team(p_slug) g
    cross join lateral private.national_team_totals(g.competition_id) t
    join profiles p on p.id = t.user_id
    where p_league is null
       or exists (select 1 from league_members m
                  where m.league_id = p_league and m.user_id = t.user_id)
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

-- The leagues of the caller, by name, for the menu of the ranking: their place in each (null when
-- they are not ranked) and how many members are. Nothing while there is no ranking.
create function national_team_leagues(p_slug text)
returns table (league_id uuid, name text, rank int, players int)
language sql stable security definer set search_path = public as $$
  with totals as materialized (
    select t.user_id, t.points
    from private.ranked_national_team(p_slug) g
    cross join lateral private.national_team_totals(g.competition_id) t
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
  )
  select mine.id, mine.name,
         (select r.rank::int from ranked r where r.league_id = mine.id and r.user_id = auth.uid()),
         coalesce((select max(r.players)::int from ranked r where r.league_id = mine.id), 0)
  from mine
  where exists (select 1 from private.ranked_national_team(p_slug))
  order by mine.name collate "fr-x-icu", mine.id
$$;
revoke execute on function national_team_leagues(text) from public, anon;
grant execute on function national_team_leagues(text) to authenticated;

-- The team of a member of one of the caller's leagues, once locked. Null for a player who is not in
-- this league, is blocked or picked nobody.
create function national_team_of(p_slug text, p_league uuid, p_player uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_league is null or not is_league_member(p_league) then
    raise exception 'only a member reads the teams of a league' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'pseudo', u.pseudo, 'bib_number', u.bib_number, 'bib_color', u.bib_color,
      'picks', (
        select jsonb_agg(private.national_team_athlete(a) order by p.picked_at, a.id)
        from national_team_picks p join athletes a on a.id = p.athlete_id
        where p.competition_id = g.competition_id and p.user_id = u.id))
    from private.open_national_team(p_slug) g
    join league_members m on m.league_id = p_league and m.user_id = p_player
    join profiles u on u.id = m.user_id
    where g.lock_at <= now() and u.blocked_at is null
      and exists (select 1 from national_team_picks p
                  where p.competition_id = g.competition_id and p.user_id = u.id));
end $$;
revoke execute on function national_team_of(text, uuid, uuid) from public, anon;
grant execute on function national_team_of(text, uuid, uuid) to authenticated;

-- As in 20261225070000_national_selection.sql, with the last day of the championship and, from the
-- lock on, the French athletes placed in its finals (public results).
create or replace function my_national_team(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lock_at', g.lock_at, 'team_size', g.team_size, 'min_per_gender', g.min_per_gender,
    'selection_points', g.selection_points, 'rare_bonus', g.rare_bonus,
    'rare_below_percent', g.rare_below_percent, 'rare_min_players', g.rare_min_players,
    'final_points', g.final_points,
    'picks', coalesce((
      select jsonb_agg(private.national_team_athlete(a) order by p.picked_at, a.id)
      from national_team_picks p join athletes a on a.id = p.athlete_id
      where p.competition_id = g.competition_id and p.user_id = auth.uid()), '[]'),
    'announcement', (
      select jsonb_build_object(
        'announced_on', s.announced_on, 'next_on', s.next_on,
        'selected', coalesce((
          select jsonb_agg(jsonb_build_object('id', d.athlete_id, 'points', d.points,
                                              'rare', d.rare))
          from national_team_selected d
          join national_team_picks p on p.competition_id = d.competition_id
                                    and p.athlete_id = d.athlete_id and p.user_id = auth.uid()
          where d.competition_id = s.competition_id), '[]'),
        'great_absent', (
          select private.national_team_athlete(a) || jsonb_build_object('percent', s.absent_percent)
          from athletes a where a.id = s.absent_id))
      from national_team_selections s
      where s.competition_id = g.competition_id and g.lock_at <= now()),
    'ends_on', (select c.ends_on from competitions c where c.id = g.competition_id),
    'finals', case when g.lock_at <= now() then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.athlete_id, 'name', f.name, 'event', f.event, 'family', f.family,
        'place', f.place, 'team', f.team) order by f.place, f.event, f.name)
      from private.national_team_finals(g.competition_id) f), '[]') else '[]' end)
  from private.open_national_team(p_slug) g
  where auth.uid() is not null
$$;
revoke execute on function my_national_team(text) from public, anon;
grant execute on function my_national_team(text) to authenticated;

-- As in 20261225040000_pentathlon_ranking.sql, with the winners of « Ma sélection » so far; the
-- domain waits for the end of the championship.
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_competitions as (
    select lc.league_id, lc.competition_id, lc.added_at, c.slug, c.ends_on
    from league_competitions lc join competitions c on c.id = lc.competition_id
    where season_of(c.ends_on) = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'closed', l.closed_at is not null,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', sc.slug, 'ends_on', sc.ends_on,
                                                           'added_at', sc.added_at)
                                        order by sc.ends_on, sc.slug)
                       from season_competitions sc where sc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object(
                                  'user_id', jp.user_id,
                                  'event_id', jp.event_id,
                                  'kind', jp.kind,
                                  'target_id', jp.target_id,
                                  'mark', jp.mark,
                                  'played_at', jp.played_at,
                                  'missed', private.joker_given_back(jp.league_id, jp.user_id,
                                                                     jp.event_id, jp.kind))
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp join events e on e.id = jp.event_id
                          where jp.league_id = l.id
                            and exists (select 1 from season_competitions sc
                                        where sc.league_id = l.id
                                          and sc.competition_id = e.competition_id)),
                         '[]'::jsonb)
    ) as j
    from leagues l
    where exists (select 1 from season_competitions sc where sc.league_id = l.id)
  )
  select jsonb_build_object(
    'witness_id', private.trophy_witness_for(p_season),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where season_of(c.ends_on) = p_season), '[]'::jsonb),
    'leagues', coalesce((select jsonb_agg(j) from league_json), '[]'::jsonb),
    'manager', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', h.league_id,
               'league_name', coalesce(ml.name, ''),
               'ended_at', h.ended_at,
               'standings', (select jsonb_agg(jsonb_build_object('user_id', x ->> 'user_id',
                                                                 'rank', (x ->> 'rank')::int))
                             from jsonb_array_elements(h.standings) x))
             order by h.ended_at, h.league_id)
      from manager_honours h left join manager_leagues ml on ml.id = h.league_id
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb),
    'exclusions', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'league_id', x.league_id)
                       order by x.league_id nulls first, x.user_id)
      from ranking_exclusions x where x.season = p_season), '[]'::jsonb),
    'pentathlons', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                                          'winners', private.pentathlon_winners(c.id))
                       order by c.ends_on, c.slug)
      from pentathlons p join competitions c on c.id = p.competition_id
      where p.ranked_at is not null and private.open_pentathlon(c.id)
        and season_of(c.ends_on) = p_season), '[]'::jsonb),
    'national_teams', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'ends_on', c.ends_on,
                                          'winners', private.national_team_winners(c.id))
                       order by c.ends_on, c.slug)
      from national_team_games g join competitions c on c.id = g.competition_id
      where season_of(c.ends_on) = p_season
        and exists (select 1 from private.ranked_national_team(c.slug))), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- As in 20261225040000_pentathlon_ranking.sql, « Ma sélection » after the pentathlon.
create or replace function admin_trophy_roll(p_season int, p_league uuid default null)
returns table (id uuid, user_id uuid, pseudo text, kind text, metal text, league_id uuid,
               league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select t.id, t.user_id, p.pseudo, t.kind, t.metal, t.league_id, t.league_name
  from trophies t join profiles p on p.id = t.user_id
  where t.season = p_season and (p_league is null or t.league_id = p_league)
  order by array_position(array['general', 'league', 'manager', 'pentathlon', 'national_team',
                                'chrono', 'record', 'witness'], t.kind),
           array_position(array['gold', 'silver', 'bronze'], t.metal), p.pseudo
  limit 200;
end $$;

-- As in 20261225040000_pentathlon_ranking.sql: neither championship game is a league.
create or replace function admin_trophy_leagues(p_season int) returns table (league_id uuid, league_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the trophy roll' using errcode = '42501';
  end if;
  return query
  select distinct on (t.league_id) t.league_id, t.league_name
  from trophies t
  where t.season = p_season and t.league_id is not null
    and t.kind not in ('pentathlon', 'national_team')
  order by t.league_id, t.awarded_at desc;
end $$;
