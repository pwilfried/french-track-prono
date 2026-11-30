-- #1210: the back-office searches athletes in the database (name, discipline, sex, country) and
-- reads one page of them, instead of loading every athlete to filter in JavaScript. Same rules as
-- searchAthletes() in src/domain/start-list.ts: case and accents ignored, names with a word that
-- starts with the query first, then names that only contain it.
-- Security invoker: the athletes policies decide who reads, the function only reads.

create function search_athletes(
  p_query text, p_discipline text, p_gender text, p_country text, p_limit integer
) returns table (athlete_id uuid, total bigint)
language sql stable set search_path = public, extensions as $$
  with q as (select lower(unaccent(trim(coalesce(p_query, '')))) as text),
  found as (
    select a.id, a.name,
           lower(unaccent(a.name)) as plain,
           q.text as q
    from athletes a, q
    where (p_discipline is null or exists (
            select 1 from athlete_disciplines d
            where d.athlete_id = a.id and d.discipline = p_discipline))
      and (p_gender is null or a.gender = p_gender)
      and (p_country is null or upper(trim(a.country_code)) = upper(trim(p_country)))
  ),
  matched as (
    select f.id, f.name,
           exists (select 1 from regexp_split_to_table(f.plain, '[\s''-]+') as w
                   where starts_with(w, f.q)) as starts_word
    from found f
    where f.q = '' or strpos(f.plain, f.q) > 0
  )
  select m.id, count(*) over ()
  from matched m
  order by not m.starts_word, m.name, m.id
  limit greatest(p_limit, 0)
$$;
revoke execute on function search_athletes(text, text, text, text, integer) from public, anon;
grant execute on function search_athletes(text, text, text, text, integer) to authenticated;

-- The countries of the athletes, each once, for the country filter.
create function athlete_countries() returns table (country_code text)
language sql stable set search_path = public as $$
  select distinct trim(a.country_code) from athletes a
$$;
revoke execute on function athlete_countries() from public, anon;
grant execute on function athlete_countries() to authenticated;
