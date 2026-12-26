-- #2519: a French championship is not on the programme of the foreign athletes. They are not
-- entered in it, yet it counted against their participation, and so against their suggested
-- Manager price.

-- 1. Same as 20261219100000, except for the level france_elite: it is on the programme of the
-- French athletes, and of another athlete only for the races they ran there (the admin's correction
-- included). Without a race there, a foreign athlete has no line for that level.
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
  ), programme as (
    select distinct season_of(m.held_on) as yr, m.race_level as lvl, m.id as competition,
           ad.discipline, a.gender::text as sex
    from race_history_meetings m
    join race_history_entries e on e.meeting_id = m.id
    join athletes a on a.id = e.athlete_id
    join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    where m.race_level <> 'other'
    union
    select distinct season_of(c.ends_on), c.race_level, c.id, ev.discipline, ev.gender::text
    from competitions c
    join events ev on ev.competition_id = c.id
    cross join this_season s
    where c.race_level <> 'other' and not c.is_draft and season_of(c.ends_on) = s.yr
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
    select ca.athlete_id, season_of(c.ends_on), c.race_level, count(*)::int
    from competition_athletes ca
    join competitions c on c.id = ca.competition_id
    cross join this_season s
    where c.race_level <> 'other' and not c.is_draft and season_of(c.ends_on) = s.yr
      and ca.athlete_id in (select id from target)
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

-- 2. The French competitions of 2027 were at the level of the World Championships: the two France
-- Élite take their own level, the others do not count (choice of Prince, 25 Dec. 2026). A database
-- without them is left as it is; the Manager calendar (manager_competitions) is not touched.
update competitions set race_level = 'france_elite'
where slug in ('france-elite-2027', 'france-elite-indoor-2027');
update competitions set race_level = 'other'
where slug in ('france-u18-u20-indoor-2027', 'france-u23-nationaux-indoor-2027', 'france-unxt-2027',
               'france-combined-events-2027', 'france-winter-throws-2027', 'open-de-france-2027');
