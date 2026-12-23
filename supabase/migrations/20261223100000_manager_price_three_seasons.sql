-- French Track Manager (#1951, decision of Prince of 19 Dec. 2026): the suggested price reads the
-- participation of the three past seasons, weighted 3 / 2 / 1 (src/domain/manager-price.ts); the
-- current season never counts. The athlete page shows the three past seasons and the current one.

-- 1. The weight of the last season is no setting any more: off the general rules. The copies of the
-- leagues already created stay as they are (rules frozen); the key left there is read by nobody.
update manager_rules
set rules = jsonb_set(rules, '{pricing,participation}',
                      (rules #> '{pricing,participation}') - 'lastSeasonWeight')
where rules #> '{pricing,participation}' ? 'lastSeasonWeight';

-- 2. Same as 20261219100000, one season wider: the current season and the three before it, for
-- anyone (the athlete page). The levels are read for one athlete only, so the cost stays the same.
create or replace function athlete_participation(p_athlete uuid)
returns table (season int, race_level text, races int, scheduled int)
language sql stable security definer set search_path = public as $$
  select p.season, p.race_level, p.races, p.scheduled
  from private.athlete_participation_levels(p_athlete) p
  where p_athlete is not null
    and p.season between season_of(private.paris_today()) - 3 and season_of(private.paris_today())
  order by p.season desc, p.race_level
$$;
revoke execute on function athlete_participation(uuid) from public, anon;
grant execute on function athlete_participation(uuid) to anon, authenticated;
