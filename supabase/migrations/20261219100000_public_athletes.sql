-- #1345: the Athletes view of the « Compétitions » tab and the athlete page of the game direction.
-- Anyone (a visitor included) reads the athletes of the game with their Manager price, their PB and
-- SB and their participation, by race level and season. Only the columns shown leave the database:
-- never the birth date, the Wikidata state, the condition or the admin's corrections as such.
-- Participation = races ÷ classed competitions (level other than 'other') of the season where the
-- athlete's main event was on the programme (decision of Prince, 19 Dec. 2026); one rule, by level,
-- read by the Manager prices of #1265 too.

-- The participation of an athlete by season and race level: the races counted as
-- athlete_race_counts does (the admin's correction included, never below zero), and the classed
-- competitions of that level and season where their event was on the programme. A meeting of the
-- past has the event on its programme when an athlete of that main discipline and sex ran it; a
-- competition of the game (published, current season only, as for the races) when it has an event
-- of that discipline and sex. One athlete, or every athlete when p_athlete is null.
create function private.athlete_participation_levels(p_athlete uuid)
returns table (athlete_id uuid, season int, race_level text, races int, scheduled int)
language sql stable security definer set search_path = public as $$
  with target as (
    select a.id, a.gender::text as sex, ad.discipline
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
  select t.id, k.yr, k.lvl, coalesce(r.n, 0), coalesce(p.n, 0)
  from target t
  join keys k on k.athlete = t.id
  left join ran r on r.athlete = t.id and r.yr = k.yr and r.lvl = k.lvl
  left join on_programme p
    on p.discipline = t.discipline and p.sex = t.sex and p.yr = k.yr and p.lvl = k.lvl
$$;
revoke execute on function private.athlete_participation_levels(uuid)
  from public, anon, authenticated;

-- Same as 20261219080000, read from the rule by level: a competition has one level, so the levels
-- add up to the season.
create or replace function admin_athlete_participation(p_athlete uuid)
returns table (athlete_id uuid, season int, races int, scheduled int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the participation' using errcode = '42501';
  end if;
  return query
  select p.athlete_id, p.season, sum(p.races)::int, sum(p.scheduled)::int
  from private.athlete_participation_levels(p_athlete) p
  group by p.athlete_id, p.season
  order by p.athlete_id, p.season desc;
end $$;

-- The season the participation is read in: the current one once the game has played 3 classed
-- competitions in it (GAMES_BEFORE_CURRENT_SEASON, src/domain/manager-price.ts), else the one before.
create function private.reference_season() returns int
language sql stable security definer set search_path = public as $$
  select case when (select count(*) from competitions c
                    where c.race_level <> 'other' and not c.is_draft
                      and season_of(c.ends_on) = season_of(private.paris_today())
                      and c.ends_on < private.paris_today()) >= 3
              then season_of(private.paris_today())
              else season_of(private.paris_today()) - 1 end
$$;
revoke execute on function private.reference_season() from public, anon, authenticated;

-- The current season and how many classed competitions of the game are over in it, for anyone:
-- the Athletes view names its reference season, the athlete page explains the current one.
create function athlete_game_season()
returns table (current_season int, games_played int)
language sql stable security definer set search_path = public as $$
  select season_of(private.paris_today()),
         (select count(*)::int from competitions c
          where c.race_level <> 'other' and not c.is_draft
            and season_of(c.ends_on) = season_of(private.paris_today())
            and c.ends_on < private.paris_today())
$$;
revoke execute on function athlete_game_season() from public, anon;
grant execute on function athlete_game_season() to anon, authenticated;

-- One page of the Athletes view, for anyone. Only the athletes with a Manager price (decision of
-- Prince, 30 Nov.: one still being imported is left out). Filters (null = all): a name (accents and
-- case ignored), the families of the main discipline, the sex, France or the other countries, a
-- race level run in the reference season (the participation then reads that level), a
-- participation of 50 % or more, a price at most. Sorts: price (most expensive first), pb and sb
-- (by discipline, best mark first, no mark last), participation (highest first, unknown last) and
-- name. p_limit 1 to 100. Returns the columns shown and how many match in all.
create function athlete_list(
  p_query text, p_families text[], p_sex text, p_france boolean, p_level text,
  p_regular boolean, p_max_price int, p_sort text, p_limit int, p_offset int
) returns table (
  athlete_id uuid, slug text, name text, country_code text, gender text, discipline text,
  family text, pb text, sb text, manager_price int, races int, scheduled int, total bigint
)
language plpgsql stable security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_query text := lower(unaccent(btrim(coalesce(p_query, ''))));
begin
  if p_sort is null or p_sort not in ('price', 'pb', 'sb', 'participation', 'name')
     or p_limit is null or p_limit not between 1 and 100
     or p_offset is null or p_offset not between 0 and 100000
     or char_length(v_query) > 40
     or (p_sex is not null and p_sex not in ('F', 'M'))
     or (p_level is not null
         and p_level not in ('diamond_league', 'championship', 'tour_gold', 'france_elite'))
     or (p_max_price is not null and p_max_price not between 1 and 10000)
     or cardinality(p_families) > 9 then
    raise exception 'invalid athlete list' using errcode = '22023';
  end if;
  return query
  with ref as (select private.reference_season() as yr),
  part as (
    select p.athlete_id as athlete, sum(p.races)::int as races, sum(p.scheduled)::int as scheduled
    from private.athlete_participation_levels(null) p, ref
    where p.season = ref.yr and (p_level is null or p.race_level = p_level)
    group by p.athlete_id
  ), listed as (
    select a.id, a.slug, a.name, a.country_code::text as country, a.gender::text as sex,
           ad.discipline, d.family, a.manager_price as price,
           coalesce(lower_is_better(ad.discipline), true) as lower_better,
           pr.mark as pb, sb.mark as sb, pr.mark_value as pb_value, sb.mark_value as sb_value,
           coalesce(pt.races, 0) as races, coalesce(pt.scheduled, 0) as scheduled
    from athletes a
    left join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    left join disciplines d on d.name = ad.discipline
    left join athlete_records pr
      on pr.athlete_id = a.id and pr.discipline = ad.discipline and pr.kind = 'pr'
    -- The SB stays on the calendar year, a rule of athletics (src/domain/athlete.ts).
    left join athlete_records sb
      on sb.athlete_id = a.id and sb.discipline = ad.discipline and sb.kind = 'sb'
     and (sb.record_date is null
          or extract(year from sb.record_date) = extract(year from private.paris_today()))
    left join part pt on pt.athlete = a.id
    where a.manager_price is not null and a.kind = 'athlete'
      and (v_query = '' or strpos(lower(unaccent(a.name)), v_query) > 0)
      and (cardinality(p_families) is null or cardinality(p_families) = 0
           or d.family = any (p_families))
      and (p_sex is null or a.gender = p_sex)
      and (p_france is null or (a.country_code = 'FRA') = p_france)
      and (p_level is null or coalesce(pt.races, 0) > 0)
      and (not coalesce(p_regular, false)
           or (coalesce(pt.scheduled, 0) > 0 and pt.races * 2 >= pt.scheduled))
      and (p_max_price is null or a.manager_price <= p_max_price)
  ), ordered as (
    select l.*,
           case when l.scheduled > 0 then least(1, l.races::numeric / l.scheduled) end as rate,
           case p_sort when 'pb' then l.pb_value when 'sb' then l.sb_value end as mark
    from listed l
  )
  select o.id, o.slug, o.name, o.country, o.sex, o.discipline, o.family, o.pb, o.sb, o.price,
         o.races, o.scheduled, count(*) over ()
  from ordered o
  order by
    case when p_sort = 'price' then o.price end desc nulls last,
    case when p_sort = 'participation' then o.rate end desc nulls last,
    case when p_sort in ('pb', 'sb') then o.mark is null end,
    case when p_sort in ('pb', 'sb') then o.discipline end,
    case when p_sort in ('pb', 'sb') and o.lower_better then o.mark end asc,
    case when p_sort in ('pb', 'sb') and not o.lower_better then o.mark end desc,
    o.name, o.id
  limit p_limit offset p_offset;
end $$;
revoke execute on function athlete_list(text, text[], text, boolean, text, boolean, int, text, int, int)
  from public, anon;
grant execute on function athlete_list(text, text[], text, boolean, text, boolean, int, text, int, int)
  to anon, authenticated;

-- The participation of one athlete by season and race level, the current season and the two before
-- it, for anyone (the athlete page).
create function athlete_participation(p_athlete uuid)
returns table (season int, race_level text, races int, scheduled int)
language sql stable security definer set search_path = public as $$
  select p.season, p.race_level, p.races, p.scheduled
  from private.athlete_participation_levels(p_athlete) p
  where p_athlete is not null
    and p.season between season_of(private.paris_today()) - 2 and season_of(private.paris_today())
  order by p.season desc, p.race_level
$$;
revoke execute on function athlete_participation(uuid) from public, anon;
grant execute on function athlete_participation(uuid) to anon, authenticated;
