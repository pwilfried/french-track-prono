-- #1915: the athletes table is read by anyone (read_all policy, 20261106200000), and until now every
-- column with it: a visitor read the birth date (Wikidata, #1191), the Wikidata and World Athletics
-- state and the Manager condition through the API (/rest/v1/athletes?select=name,birth_date).
-- Decision of 23 Nov. 2026: the birth date is never shown. Row level security cannot hide a column,
-- so anon and authenticated now read only the public columns; the admin reads the others through
-- the admin_athletes view, empty for anyone else.
-- A column added to athletes later is hidden by default: grant it below if it is public.
-- Repris de #1926: athlete_race_counts gave the admin's hand correction to any player.
-- Error codes: 42501 not an admin.

revoke select on athletes from anon, authenticated;
grant select (id, slug, name, country_code, gender, kind, photo_url, manager_price, wikipedia_url)
  on athletes to anon, authenticated;

-- Every column, for the back-office and the weekly scripts (service_role counts as an admin). The
-- view runs with the rights of its owner, so the filter on is_admin() is what keeps it closed;
-- security_barrier keeps a caller's own conditions from running before it.
create view admin_athletes with (security_barrier = true) as
  select id, slug, name, country_code, gender, kind, photo_url, manager_price, wikipedia_url,
         manager_condition, birth_date, wikidata_id, wikidata_status,
         world_athletics_id, world_athletics_status
  from athletes
  where is_admin();
revoke all on admin_athletes from public, anon, authenticated;
grant select on admin_athletes to authenticated, service_role;

-- The races of an athlete by season and level, with the admin's correction: admins only. The
-- public pages read the participation through athlete_participation (20261219100000).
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
    select season_of(c.ends_on) as yr, c.race_level as lvl, count(*)::int as n
    from competition_athletes ca
    join competitions c on c.id = ca.competition_id
    where ca.athlete_id = p_athlete and c.race_level <> 'other' and not c.is_draft
      and season_of(c.ends_on) = season_of((now() at time zone 'Europe/Paris')::date)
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
