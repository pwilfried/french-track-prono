-- #2640: a race known both ways, as a competition of the game and as an imported meeting, counted
-- twice. A count the admin set to zero before the second way came in then went back to one: on the
-- athlete page during the season, and in the suggested Manager prices once it was over.

-- 1. The races an athlete has from the game: the published competitions they are entered in, of a
-- level that counts. Not the ones their meetings already hold: same level, held on one of the days
-- of the competition. Two real races of one level on the same days cannot be told apart, and
-- count once. Read by the three functions below, so that they agree.
create view private.athlete_game_races as
  select ca.athlete_id, season_of(c.ends_on) as season, c.race_level
  from competition_athletes ca
  join competitions c on c.id = ca.competition_id
  where not c.is_draft and c.race_level <> 'other'
    and not exists (select 1 from race_history_entries e
                    join race_history_meetings m on m.id = e.meeting_id
                    where e.athlete_id = ca.athlete_id and m.race_level = c.race_level
                      and m.held_on between c.starts_on and c.ends_on);
revoke all on private.athlete_game_races from public, anon, authenticated;

-- 2. Same as 20261223000000, with the races of the game above.
create or replace function athlete_race_counts(p_athlete uuid)
returns table (season int, race_level text, history int, game int, adjustment int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the race counts' using errcode = '42501';
  end if;
  return query
  with past as (
    select season_of(m.held_on) as yr, m.race_level as lvl, count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    where e.athlete_id = p_athlete and m.race_level <> 'other'
    group by 1, 2
  ), played as (
    select g.season as yr, g.race_level as lvl, count(*)::int as n
    from private.athlete_game_races g
    where g.athlete_id = p_athlete and g.season = season_of(private.paris_today())
    group by 1, 2
  ), fixed as (
    select a.season as yr, a.race_level as lvl, a.delta as n
    from athlete_race_adjustments a where a.athlete_id = p_athlete
  ), keys as (
    select yr, lvl from past union select yr, lvl from played union select yr, lvl from fixed
  )
  select k.yr, k.lvl, coalesce(p.n, 0), coalesce(g.n, 0), coalesce(f.n, 0)
  from keys k
  left join past p on p.yr = k.yr and p.lvl = k.lvl
  left join played g on g.yr = k.yr and g.lvl = k.lvl
  left join fixed f on f.yr = k.yr and f.lvl = k.lvl
  order by k.yr desc, k.lvl;
end;
$$;
revoke execute on function athlete_race_counts(uuid) from public, anon;
grant execute on function athlete_race_counts(uuid) to authenticated;

-- 3. Same as 20261226112628, with the races of the game above.
create or replace function private.manager_price_eligible_athletes()
returns setof uuid
language sql stable security definer set search_path = public as $$
  with counted as (
    select e.athlete_id as athlete, season_of(m.held_on) as yr, m.race_level as lvl,
           count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    group by 1, 2, 3
    union all
    select g.athlete_id, g.season, g.race_level, count(*)::int
    from private.athlete_game_races g
    where not exists (select 1 from athlete_race_adjustments j
                      where j.athlete_id = g.athlete_id and j.season = g.season
                        and j.race_level = g.race_level and not j.with_game)
    group by 1, 2, 3
    union all
    select j.athlete_id, j.season, j.race_level, j.delta from athlete_race_adjustments j
  ), ran as (
    select athlete from counted
    where lvl in ('diamond_league', 'championship', 'tour_gold')
      and yr <= season_of(private.paris_today())
    group by athlete, yr, lvl having sum(n) > 0
  )
  select distinct athlete from ran
$$;
revoke execute on function private.manager_price_eligible_athletes() from public, anon, authenticated;

-- 4. Same as 20261226072519, with the races of the game above; the programme counts the competition
-- once too, or an athlete who ran it would read 1 out of 2.
create or replace function private.athlete_participation_levels(p_athlete uuid)
returns table (athlete_id uuid, season int, race_level text, races int, scheduled int)
language sql stable security definer set search_path = public as $$
  with target as (
    select a.id, a.gender::text as sex, a.country_code = 'FRA' as french, ad.discipline
    from athletes a
    join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    where p_athlete is null or a.id = p_athlete
  ), this_season as (
    select season_of(private.paris_today()) as yr
  ), past_programme as (
    select distinct season_of(m.held_on) as yr, m.race_level as lvl, m.id as competition,
           ad.discipline, a.gender::text as sex, m.held_on
    from race_history_meetings m
    join race_history_entries e on e.meeting_id = m.id
    join athletes a on a.id = e.athlete_id
    join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    where m.race_level <> 'other'
  ), programme as (
    select yr, lvl, competition, discipline, sex from past_programme
    union
    select distinct season_of(c.ends_on), c.race_level, c.id, ev.discipline, ev.gender::text
    from competitions c
    join events ev on ev.competition_id = c.id
    cross join this_season s
    where c.race_level <> 'other' and not c.is_draft and season_of(c.ends_on) = s.yr
      and not exists (select 1 from past_programme p
                      where p.lvl = c.race_level and p.discipline = ev.discipline
                        and p.sex = ev.gender::text and p.held_on between c.starts_on and c.ends_on)
  ), on_programme as (
    select yr, lvl, discipline, sex, count(distinct competition)::int as n
    from programme group by yr, lvl, discipline, sex
  ), counted as (
    select e.athlete_id as athlete, season_of(m.held_on) as yr, m.race_level as lvl,
           count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    where m.race_level <> 'other' and e.athlete_id in (select id from target)
    group by 1, 2, 3
    union all
    select g.athlete_id, g.season, g.race_level, count(*)::int
    from private.athlete_game_races g
    join this_season s on s.yr = g.season
    where g.athlete_id in (select id from target)
    group by 1, 2, 3
    union all
    select j.athlete_id, j.season, j.race_level, j.delta
    from athlete_race_adjustments j
    where j.athlete_id in (select id from target)
  ), ran as (
    select athlete, yr, lvl, greatest(0, sum(n))::int as n from counted group by athlete, yr, lvl
  ), keys as (
    select athlete, yr, lvl from ran
    union
    select t.id, p.yr, p.lvl from target t
    join on_programme p on p.discipline = t.discipline and p.sex = t.sex
  )
  select t.id, k.yr, k.lvl, coalesce(r.n, 0),
         case when k.lvl = 'france_elite' and not t.french
              then least(coalesce(r.n, 0), coalesce(p.n, 0))
              else coalesce(p.n, 0) end
  from target t
  join keys k on k.athlete = t.id
  left join ran r on r.athlete = t.id and r.yr = k.yr and r.lvl = k.lvl
  left join on_programme p
    on p.discipline = t.discipline and p.sex = t.sex and p.yr = k.yr and p.lvl = k.lvl
  where k.lvl <> 'france_elite' or t.french or coalesce(r.n, 0) > 0
$$;
revoke execute on function private.athlete_participation_levels(uuid)
  from public, anon, authenticated;
