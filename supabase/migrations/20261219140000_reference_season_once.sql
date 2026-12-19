-- The Athletes list and the Manager catalogue timed out in production (anon statement_timeout = 3 s):
-- `p.season = private.reference_season()` was evaluated once per participation row (about 0.4 ms
-- each, 7 500 rows since the 2023-24 history), 3.4 s against 0.5 s with the season as a constant.
-- A scalar subquery is an InitPlan: the reference season is computed once per call. Same results.

create or replace function athlete_list(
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
    from private.athlete_participation_levels(null) p
    where p.season = (select yr from ref) and (p_level is null or p.race_level = p_level)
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

create or replace function manager_catalogue(p_league uuid)
returns table (athlete_id uuid, slug text, name text, country_code text, sex text,
               discipline text, family text, pb text, sb text, price int, available boolean,
               races int, scheduled int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_manager_member(p_league) then
    raise exception 'only a participant reads the catalogue' using errcode = '42501';
  end if;
  return query
  with part as (
    select p.athlete_id as athlete, sum(p.races)::int as races, sum(p.scheduled)::int as scheduled
    from private.athlete_participation_levels(null) p
    where p.season = (select private.reference_season())
    group by p.athlete_id
  )
  select a.id, a.slug, a.name, a.country_code::text, a.gender::text, d.name, d.family,
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'pr'),
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'sb'),
         a.manager_price,
         not exists (select 1 from manager_awards w
                     where w.league_id = p_league and w.athlete_id = a.id),
         coalesce(pt.races, 0), coalesce(pt.scheduled, 0)
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  left join part pt on pt.athlete = a.id
  where a.manager_price is not null and a.kind = 'athlete' and a.gender in ('F', 'M')
    and d.family <> 'relay'
  order by a.name;
end $$;
