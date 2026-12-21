-- Back-office athletes (#2016): the duplicate sheet shows how many predictions name each athlete,
-- so the admin sees which one to keep. Same rule and same rights as admin_next_athlete_duplicate
-- (#1318); only the two counts are new.
drop function admin_next_athlete_duplicate();
create function admin_next_athlete_duplicate()
returns table (
  total int, a_id uuid, a_slug text, a_name text, a_country text, a_discipline text,
  a_wikidata boolean, a_entries int, a_predictions int,
  b_id uuid, b_slug text, b_name text, b_country text, b_discipline text,
  b_wikidata boolean, b_entries int, b_predictions int,
  same_spelling boolean
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read the data quality' using errcode = '42501';
  end if;
  return query
    with pairs as (
      select p.*, x.name as xn from private.athlete_duplicate_pairs() p join athletes x on x.id = p.a
    )
    select (select count(*)::int from pairs),
      x.id, x.slug, x.name, x.country_code::text,
      (select d.discipline from athlete_disciplines d where d.athlete_id = x.id order by d.is_primary desc, d.discipline limit 1),
      x.wikidata_status = 'linked', (select count(*)::int from entries e where e.athlete_id = x.id),
      (select count(*)::int from predictions r where x.id in (r.p1, r.p2, r.p3)),
      y.id, y.slug, y.name, y.country_code::text,
      (select d.discipline from athlete_disciplines d where d.athlete_id = y.id order by d.is_primary desc, d.discipline limit 1),
      y.wikidata_status = 'linked', (select count(*)::int from entries e where e.athlete_id = y.id),
      (select count(*)::int from predictions r where y.id in (r.p1, r.p2, r.p3)),
      p.same_spelling
    from pairs p join athletes x on x.id = p.a join athletes y on y.id = p.b
    order by p.xn, p.a, p.b limit 1;
end $$;
revoke execute on function admin_next_athlete_duplicate() from public, anon;
grant execute on function admin_next_athlete_duplicate() to authenticated;
