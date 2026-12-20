-- Back-office athletes (#1318): the data quality counters (to link, possible duplicates, no
-- discipline, no price, no record), the athletes behind each counter, and the duplicate review:
-- "not a duplicate" is remembered. Admin only. The merge itself is the existing one (#1214).

create table athlete_not_duplicates (
  athlete_a uuid not null references athletes(id) on delete cascade,
  athlete_b uuid not null references athletes(id) on delete cascade,
  primary key (athlete_a, athlete_b),
  check (athlete_a < athlete_b)
);
alter table athlete_not_duplicates enable row level security;
revoke all on athlete_not_duplicates from public, anon, authenticated;

-- Pairs of athletes with the same name once accents, case and punctuation are dropped, same
-- category, not marked "not a duplicate". `a` is the smaller id.
create function private.athlete_duplicate_pairs() returns table (a uuid, b uuid, same_spelling boolean)
language sql stable security definer set search_path = public as $$
  select x.id, y.id, x.name = y.name
  from athletes x
  join athletes y on x.id < y.id and x.gender = y.gender
    and regexp_replace(lower(extensions.unaccent(x.name)), '[^a-z0-9]', '', 'g')
      = regexp_replace(lower(extensions.unaccent(y.name)), '[^a-z0-9]', '', 'g')
  where x.kind = 'athlete' and y.kind = 'athlete'
    and not exists (
      select 1 from athlete_not_duplicates n where n.athlete_a = x.id and n.athlete_b = y.id
    )
$$;
revoke execute on function private.athlete_duplicate_pairs() from public, anon, authenticated;

create function admin_athlete_quality_counts()
returns table (to_link int, duplicates int, no_discipline int, no_price int, no_record int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read the data quality' using errcode = '42501';
  end if;
  return query select
    (select count(*)::int from athletes where wikidata_status = 'to_review'),
    (select count(*)::int from private.athlete_duplicate_pairs()),
    (select count(*)::int from athletes a where a.kind = 'athlete'
      and not exists (select 1 from athlete_disciplines d where d.athlete_id = a.id)),
    (select count(*)::int from athletes where kind = 'athlete' and manager_price is null),
    (select count(*)::int from athletes a where a.kind = 'athlete'
      and not exists (select 1 from athlete_records r where r.athlete_id = a.id and r.kind = 'pr'));
end $$;
revoke execute on function admin_athlete_quality_counts() from public, anon;
grant execute on function admin_athlete_quality_counts() to authenticated;

-- The athletes behind one counter, by name: `p_kind` is to_link, duplicates, no_discipline,
-- no_price or no_record.
create function admin_athletes_by_quality(p_kind text, p_limit int)
returns table (athlete_id uuid, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read the data quality' using errcode = '42501';
  end if;
  if p_kind not in ('to_link', 'duplicates', 'no_discipline', 'no_price', 'no_record') then
    raise exception 'unknown quality filter' using errcode = '22023';
  end if;
  return query
    with hits as (
      select a.id, a.name from athletes a
      where case p_kind
        when 'to_link' then a.wikidata_status = 'to_review'
        when 'duplicates' then a.id in (
          select p.a from private.athlete_duplicate_pairs() p
          union select p.b from private.athlete_duplicate_pairs() p)
        when 'no_discipline' then a.kind = 'athlete'
          and not exists (select 1 from athlete_disciplines d where d.athlete_id = a.id)
        when 'no_price' then a.kind = 'athlete' and a.manager_price is null
        else a.kind = 'athlete'
          and not exists (select 1 from athlete_records r where r.athlete_id = a.id and r.kind = 'pr')
      end
    )
    select h.id, count(*) over () from hits h order by h.name, h.id limit greatest(p_limit, 1);
end $$;
revoke execute on function admin_athletes_by_quality(text, int) from public, anon;
grant execute on function admin_athletes_by_quality(text, int) to authenticated;

-- The next possible duplicate, with what the admin needs to choose.
create function admin_next_athlete_duplicate()
returns table (
  total int, a_id uuid, a_slug text, a_name text, a_country text, a_discipline text,
  a_wikidata boolean, a_entries int,
  b_id uuid, b_slug text, b_name text, b_country text, b_discipline text,
  b_wikidata boolean, b_entries int,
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
      y.id, y.slug, y.name, y.country_code::text,
      (select d.discipline from athlete_disciplines d where d.athlete_id = y.id order by d.is_primary desc, d.discipline limit 1),
      y.wikidata_status = 'linked', (select count(*)::int from entries e where e.athlete_id = y.id),
      p.same_spelling
    from pairs p join athletes x on x.id = p.a join athletes y on y.id = p.b
    order by p.xn, p.a, p.b limit 1;
end $$;
revoke execute on function admin_next_athlete_duplicate() from public, anon;
grant execute on function admin_next_athlete_duplicate() to authenticated;

create function admin_mark_not_duplicate(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can review duplicates' using errcode = '42501';
  end if;
  if p_a = p_b then
    raise exception 'two different athletes' using errcode = '22023';
  end if;
  insert into athlete_not_duplicates (athlete_a, athlete_b)
  values (least(p_a, p_b), greatest(p_a, p_b)) on conflict do nothing;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', least(p_a, p_b), 'not_duplicate_of', greatest(p_a, p_b)));
end $$;
revoke execute on function admin_mark_not_duplicate(uuid, uuid) from public, anon;
grant execute on function admin_mark_not_duplicate(uuid, uuid) to authenticated;

-- "Annuler" after "Pas un doublon".
create function admin_unmark_not_duplicate(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can review duplicates' using errcode = '42501';
  end if;
  delete from athlete_not_duplicates
  where athlete_a = least(p_a, p_b) and athlete_b = greatest(p_a, p_b);
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', least(p_a, p_b), 'duplicate_again', greatest(p_a, p_b)));
end $$;
revoke execute on function admin_unmark_not_duplicate(uuid, uuid) from public, anon;
grant execute on function admin_unmark_not_duplicate(uuid, uuid) to authenticated;
