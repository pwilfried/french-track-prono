-- #1392: the PB and SB of every discipline, read on the public athlete pages of World Athletics
-- (written agreement of the owner, kept outside the repository; see
-- docs/decisions/athletes-world-athletics.md).
--   * athlete_records and athlete_record_gaps: a surface (outdoor, indoor) in the key, outdoor by
--     default (#1949): an indoor PB no longer replaces the outdoor one. Our results, the admin,
--     Wikidata, the Manager and the lists stay on outdoor records, as before;
--   * the indoor disciplines and the missing distances; « 60m » becomes « 60 m »;
--   * athletes linked to their World Athletics page (world_athletics_id) with the state of the
--     link; athlete_world_athletics_candidates: the page the admin validates when in doubt;
--   * admin_wa_save_*: the writes of the script, for the service_role only;
--   * Wikidata never replaces a World Athletics record, nor its gap.
-- Error codes: 22023 invalid argument.

-- 1. The surface in the key. The gaps point at a record: their key follows.
alter table athlete_record_gaps drop constraint athlete_record_gaps_athlete_id_discipline_kind_fkey;
alter table athlete_records
  add column surface text not null default 'outdoor' check (surface in ('outdoor', 'indoor')),
  drop constraint athlete_records_pkey,
  add primary key (athlete_id, discipline, kind, surface);
alter table athlete_record_gaps
  add column surface text not null default 'outdoor' check (surface in ('outdoor', 'indoor')),
  drop constraint athlete_record_gaps_pkey,
  add primary key (athlete_id, discipline, kind, surface),
  add constraint athlete_record_gaps_record_fkey foreign key (athlete_id, discipline, kind, surface)
    references athlete_records (athlete_id, discipline, kind, surface) on delete cascade;

-- 2. Disciplines. Every reference to a discipline follows a rename (on update cascade).
update disciplines set name = '60 m'
where name = '60m' and not exists (select 1 from disciplines where name = '60 m');
insert into disciplines (name, family, unit, lower_is_better, tolerance) values
  ('50 m', 'sprint', 'time', true, 0.05),
  ('60 m', 'sprint', 'time', true, 0.05),
  ('150 m', 'sprint', 'time', true, 0.05),
  ('300 m', 'sprint', 'time', true, 0.05),
  ('60 m haies', 'hurdles', 'time', true, 0.05),
  ('1000 m', 'middle', 'time', true, 0.5),
  ('Mile', 'middle', 'time', true, 0.5),
  ('2000 m', 'middle', 'time', true, 0.5),
  ('3000 m', 'long', 'time', true, 2),
  ('Pentathlon', 'combined', 'points', false, 50)
on conflict (name) do nothing;

-- 3. The link to the page of World Athletics (the number at the end of its address).
alter table athletes
  add column world_athletics_id text unique check (world_athletics_id ~ '^[1-9][0-9]{0,11}$'),
  add column world_athletics_status text not null default 'unknown'
    check (world_athletics_status in ('unknown', 'linked', 'to_review')),
  add constraint athletes_world_athletics_linked
    check ((world_athletics_status = 'linked') = (world_athletics_id is not null));

-- The page(s) of an athlete to_review, replaced at each run. Read by the admin only.
create table athlete_world_athletics_candidates (
  athlete_id         uuid not null references athletes(id) on delete cascade,
  world_athletics_id text not null check (world_athletics_id ~ '^[1-9][0-9]{0,11}$'),
  name               text not null check (char_length(name) between 1 and 200),
  country_code       char(3),
  primary key (athlete_id, world_athletics_id)
);

alter table athlete_world_athletics_candidates enable row level security;
create policy admin_read on athlete_world_athletics_candidates
  for select to authenticated using (is_admin());
revoke all on athlete_world_athletics_candidates from anon;
revoke insert, update, delete, truncate on athlete_world_athletics_candidates from authenticated;

-- 4. The script. A sure link: only an athlete not linked yet, to a page no other athlete has. A
-- link once set changes only by the admin. True when written.
create function admin_wa_save_link(p_athlete uuid, p_world_athletics_id text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_world_athletics_id is null or p_world_athletics_id !~ '^[1-9][0-9]{0,11}$' then
    raise exception 'invalid World Athletics id' using errcode = '22023';
  end if;
  if exists (select 1 from athletes
             where world_athletics_id = p_world_athletics_id and id <> p_athlete) then
    return false;
  end if;
  update athletes set world_athletics_id = p_world_athletics_id, world_athletics_status = 'linked'
  where id = p_athlete and world_athletics_status in ('unknown', 'to_review');
  if not found then
    return false;
  end if;
  delete from athlete_world_athletics_candidates where athlete_id = p_athlete;
  return true;
end $$;

-- The script: the page(s) of an athlete it cannot link alone ([{world_athletics_id, name,
-- country_code}], 10 at most), in place of the previous ones. True when written (to_review).
create function admin_wa_save_candidates(p_athlete uuid, p_candidates jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if p_candidates is null or jsonb_typeof(p_candidates) <> 'array'
     or jsonb_array_length(p_candidates) not between 1 and 10 then
    raise exception 'invalid candidates' using errcode = '22023';
  end if;
  update athletes set world_athletics_status = 'to_review'
  where id = p_athlete and world_athletics_status in ('unknown', 'to_review');
  if not found then
    return false;
  end if;
  delete from athlete_world_athletics_candidates where athlete_id = p_athlete;
  insert into athlete_world_athletics_candidates (athlete_id, world_athletics_id, name, country_code)
  select p_athlete, c ->> 'world_athletics_id', left(btrim(c ->> 'name'), 200),
         upper(nullif(c ->> 'country_code', ''))
  from jsonb_array_elements(p_candidates) as c
  on conflict do nothing;
  return true;
end $$;

-- The script: a PB or an SB read on the page of the athlete, for one discipline and one surface.
--   * a verified record (typed by the admin) is never replaced: a different value is kept as a
--     gap (#1319), the same value clears it;
--   * any other record is replaced (Wikidata included), except one of our results when it is
--     better (or, for an SB, from the same year and better).
-- A discipline we do not have is skipped. True when the record is written.
create function admin_wa_save_record(
  p_athlete uuid, p_world_athletics_id text, p_discipline text, p_kind text, p_surface text,
  p_mark text, p_value numeric, p_date date, p_meeting text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  written int;
  protected numeric;
begin
  if p_kind is null or p_kind not in ('pr', 'sb')
     or p_surface is null or p_surface not in ('outdoor', 'indoor')
     or p_mark is null or char_length(p_mark) not between 1 and 40
     or p_value is null or p_value <= 0 then
    raise exception 'invalid record' using errcode = '22023';
  end if;
  if not exists (select 1 from athletes
                 where id = p_athlete and world_athletics_id = p_world_athletics_id)
     or not exists (select 1 from disciplines where name = p_discipline) then
    return false;
  end if;
  select r.mark_value into protected from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = p_kind
    and r.surface = p_surface and r.verified;
  if found then
    if protected = p_value then
      delete from athlete_record_gaps
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
        and surface = p_surface;
    else
      insert into athlete_record_gaps as g
        (athlete_id, discipline, kind, surface, source, mark, mark_value, record_date, meeting_name)
      values (p_athlete, p_discipline, p_kind, p_surface, 'world_athletics', p_mark, p_value,
              p_date, left(p_meeting, 200))
      on conflict (athlete_id, discipline, kind, surface) do update
        set source = excluded.source, mark = excluded.mark, mark_value = excluded.mark_value,
            record_date = excluded.record_date, meeting_name = excluded.meeting_name, read_at = now(),
            settled = case when g.mark_value = excluded.mark_value then g.settled end,
            previous = case when g.mark_value = excluded.mark_value then g.previous end;
    end if;
    return false;
  end if;
  insert into athlete_records as r
    (athlete_id, discipline, kind, surface, mark, mark_value, record_date, meeting_name, verified,
     source)
  values (p_athlete, p_discipline, p_kind, p_surface, p_mark, p_value, p_date, left(p_meeting, 200),
          false, 'world_athletics')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'world_athletics'
    where not r.verified
      and (r.source is distinct from 'results'
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value)
           or (r.kind = 'sb'
               and coalesce(extract(year from r.record_date) < extract(year from excluded.record_date),
                            true)));
  get diagnostics written = row_count;
  return written > 0;
end $$;

revoke execute on function admin_wa_save_link(uuid, text) from public, anon, authenticated;
revoke execute on function admin_wa_save_candidates(uuid, jsonb) from public, anon, authenticated;
revoke execute on function admin_wa_save_record(uuid, text, text, text, text, text, numeric, date, text)
  from public, anon, authenticated;
grant execute on function admin_wa_save_link(uuid, text) to service_role;
grant execute on function admin_wa_save_candidates(uuid, jsonb) to service_role;
grant execute on function admin_wa_save_record(uuid, text, text, text, text, text, numeric, date, text)
  to service_role;

-- 5. Wikidata after World Athletics. As in 20261220150000_athlete_record_gaps.sql, on the outdoor
-- PR, and a record or a gap read on World Athletics stays.
create or replace function admin_wikidata_save_record(
  p_athlete uuid, p_wikidata_id text, p_discipline text, p_mark text, p_value numeric,
  p_date date, p_meeting text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  written int;
  protected numeric;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if not exists (select 1 from athletes where id = p_athlete and wikidata_id = p_wikidata_id) then
    return false;
  end if;
  select r.mark_value into protected from athlete_records r
  where r.athlete_id = p_athlete and r.discipline = p_discipline and r.kind = 'pr'
    and r.surface = 'outdoor' and r.verified;
  if found then
    if protected = p_value then
      delete from athlete_record_gaps
      where athlete_id = p_athlete and discipline = p_discipline and kind = 'pr'
        and surface = 'outdoor' and source = 'wikidata';
    else
      insert into athlete_record_gaps as g
        (athlete_id, discipline, kind, surface, source, mark, mark_value, record_date, meeting_name)
      values (p_athlete, p_discipline, 'pr', 'outdoor', 'wikidata', p_mark, p_value, p_date,
              left(p_meeting, 200))
      on conflict (athlete_id, discipline, kind, surface) do update
        set source = excluded.source, mark = excluded.mark, mark_value = excluded.mark_value,
            record_date = excluded.record_date, meeting_name = excluded.meeting_name, read_at = now(),
            settled = case when g.mark_value = excluded.mark_value then g.settled end,
            previous = case when g.mark_value = excluded.mark_value then g.previous end
        where g.source = 'wikidata';
    end if;
    return false;
  end if;
  insert into athlete_records as r
    (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, verified, source)
  values (p_athlete, p_discipline, 'pr', p_mark, p_value, p_date, p_meeting, false, 'wikidata')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, source = 'wikidata'
    where not r.verified
      and r.source is distinct from 'world_athletics'
      and (r.source is distinct from 'results'
           or is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  get diagnostics written = row_count;
  return written > 0;
end $$;

-- 6. The admin types an outdoor record (the indoor ones come with #1968). As in
-- 20261220150000_athlete_record_gaps.sql, on the outdoor row only.
create or replace function admin_set_athlete_record(
  p_athlete uuid, p_discipline text, p_kind text, p_mark text, p_value numeric, p_date date
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_kind not in ('pr', 'sb') then
    raise exception 'only PR and SB are entered here' using errcode = '22023';
  end if;
  if p_mark is null or p_mark = '' then
    delete from athlete_records
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  else
    insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
    values (p_athlete, p_discipline, p_kind, p_mark, p_value, p_date, true, 'admin')
    on conflict (athlete_id, discipline, kind, surface) do update
      set mark = excluded.mark, mark_value = excluded.mark_value,
          record_date = excluded.record_date, meeting_name = null, verified = true, source = 'admin';
    delete from athlete_record_gaps g
    where g.athlete_id = p_athlete and g.discipline = p_discipline and g.kind = p_kind
      and g.surface = 'outdoor' and (g.settled = 'taken' or g.mark_value = p_value);
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind, 'mark', p_mark));
end $$;

-- 7. The admin settles a gap of an outdoor record: as in 20261220150000_athlete_record_gaps.sql,
-- on the outdoor rows only (an indoor record is never typed by the admin yet, so it has no gap).
create or replace function admin_settle_record_gap(
  p_athlete uuid, p_discipline text, p_kind text, p_choice text
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  gap athlete_record_gaps%rowtype;
  rec athlete_records%rowtype;
begin
  if not is_admin() then
    raise exception 'only an admin can edit an athlete' using errcode = '42501';
  end if;
  if p_choice is null or p_choice not in ('keep', 'take', 'reopen') then
    raise exception 'invalid choice' using errcode = '22023';
  end if;
  select * into gap from athlete_record_gaps
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
    and surface = 'outdoor'
  for update;
  if not found or (p_choice = 'reopen') = (gap.settled is null) then
    return false;
  end if;
  select * into rec from athlete_records
  where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
    and surface = 'outdoor'
  for update;

  if p_choice = 'keep' then
    update athlete_record_gaps set settled = 'kept'
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  elsif p_choice = 'take' then
    update athlete_record_gaps
    set settled = 'taken',
        previous = jsonb_build_object('mark', rec.mark, 'mark_value', rec.mark_value,
          'record_date', rec.record_date, 'meeting_name', rec.meeting_name,
          'verified', rec.verified, 'source', rec.source)
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
    update athlete_records
    set mark = gap.mark, mark_value = gap.mark_value, record_date = gap.record_date,
        meeting_name = gap.meeting_name, verified = false, source = gap.source
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  else
    if gap.settled = 'taken' and gap.previous is not null then
      update athlete_records
      set mark = gap.previous ->> 'mark', mark_value = (gap.previous ->> 'mark_value')::numeric,
          record_date = (gap.previous ->> 'record_date')::date,
          meeting_name = gap.previous ->> 'meeting_name',
          verified = (gap.previous ->> 'verified')::boolean, source = gap.previous ->> 'source'
      where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
        and surface = 'outdoor';
    end if;
    update athlete_record_gaps set settled = null, previous = null
    where athlete_id = p_athlete and discipline = p_discipline and kind = p_kind
      and surface = 'outdoor';
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('athlete', p_athlete, 'discipline', p_discipline, 'kind', p_kind,
      'gap', p_choice, 'mark', gap.mark));
  return true;
end $$;

-- 8. Our results: as in 20261214190000_draft_competition_results.sql, with the new key (outdoor,
-- as before).
create or replace function update_records_from_result() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  value numeric := parse_mark(new.mark);
  e record;
begin
  if value is null then
    return new;
  end if;
  select ev.discipline, ev.starts_at::date as day, c.name as meeting, c.is_draft into e
  from events ev join competitions c on c.id = ev.competition_id
  where ev.id = new.event_id;
  if e.is_draft then
    return new;
  end if;

  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
  values (new.athlete_id, e.discipline, 'pr', new.mark, value, e.day, e.meeting, 'results')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name, source = 'results'
    where is_better_mark(r.discipline, r.mark_value, excluded.mark_value);

  insert into athlete_records as r (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
  values (new.athlete_id, e.discipline, 'sb', new.mark, value, e.day, e.meeting, 'results')
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value,
        record_date = excluded.record_date, meeting_name = excluded.meeting_name, source = 'results'
    where extract(year from r.record_date) < extract(year from excluded.record_date)
       or (extract(year from r.record_date) = extract(year from excluded.record_date)
           and is_better_mark(r.discipline, r.mark_value, excluded.mark_value));
  return new;
end $$;

-- 9. The readers of a PB or an SB stay on outdoor records (the Manager prices and statistics
-- included, #1949). As in 20261219140000_reference_season_once.sql,
-- 20261129170000_manager_scout_express_transfer.sql and 20261129150000_manager_personal_best.sql.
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
     and pr.surface = 'outdoor'
    -- The SB stays on the calendar year, a rule of athletics (src/domain/athlete.ts).
    left join athlete_records sb
      on sb.athlete_id = a.id and sb.discipline = ad.discipline and sb.kind = 'sb'
     and sb.surface = 'outdoor'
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
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'pr'
            and r.surface = 'outdoor'),
         (select r.mark from athlete_records r
          where r.athlete_id = a.id and r.discipline = d.name and r.kind = 'sb'
            and r.surface = 'outdoor'),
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

create or replace function play_manager_joker(p_league uuid, p_competition uuid, p_kind text,
                                   p_athlete uuid default null, p_discipline text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_home boolean;
  v_opponent uuid;
  v_discipline text;
  v_record athlete_records%rowtype;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  if now() >= private.manager_lineup_lock(p_competition) then
    raise exception 'lineup locked: the competition has started' using errcode = 'FT023';
  end if;
  if p_kind = 'express_transfer' then
    raise exception 'the express transfer is not played on a matchday' using errcode = 'FT050';
  end if;
  if not exists (select 1 from manager_league_jokers where league_id = p_league and kind = p_kind)
     or exists (select 1 from manager_joker_plays
                where league_id = p_league and user_id = v_uid and kind = p_kind
                  and competition_id <> p_competition) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  if exists (select 1 from manager_joker_plays
             where league_id = p_league and user_id = v_uid and competition_id = p_competition
               and kind = 'scout') then
    raise exception 'the scout stays on the matchday' using errcode = 'FT057';
  end if;
  select d.home, d.opponent_id into v_home, v_opponent
  from private.manager_duel_side(p_league, p_competition, v_uid) d;
  if v_opponent is null then
    raise exception 'no head-to-head on this competition' using errcode = 'FT048';
  end if;
  if p_kind = 'home_advantage' and not v_home then
    raise exception 'the home advantage is played at home' using errcode = 'FT049';
  end if;

  if p_kind in ('coaching', 'home_advantage', 'scout') then
    if p_athlete is not null or p_discipline is not null then
      raise exception 'this joker has no target' using errcode = 'FT050';
    end if;
  elsif p_athlete is null
     or (p_kind = 'false_start'
         and not exists (select 1 from private.manager_team(p_league, v_opponent) t
                         where t.athlete_id = p_athlete))
     or (p_kind in ('captain', 'extended_bench', 'personal_best')
         and not exists (select 1 from private.manager_team(p_league, v_uid) t
                         where t.athlete_id = p_athlete))
     or (p_kind = 'extended_bench'
         and private.manager_on_sheet(p_league, p_competition, v_uid, p_athlete))
     or (p_kind = 'personal_best'
         and not private.manager_is_starter(p_league, p_competition, v_uid, p_athlete)) then
    raise exception 'this target does not fit the joker' using errcode = 'FT050';
  elsif p_kind <> 'extended_bench' and p_discipline is not null then
    raise exception 'this joker has no discipline' using errcode = 'FT050';
  end if;
  if p_kind = 'extended_bench' then
    select o.discipline into v_discipline
    from private.manager_discipline_options(p_competition, p_athlete) o
    where o.discipline = coalesce(p_discipline, o.discipline)
    order by o.rank limit 1;
    if v_discipline is null then
      raise exception 'the athlete cannot count in this discipline' using errcode = 'FT050';
    end if;
  end if;

  if p_kind = 'personal_best' then
    v_discipline := private.manager_starter_discipline(p_league, p_competition, v_uid, p_athlete);
    select * into v_record from athlete_records r
    where r.athlete_id = p_athlete and r.discipline = v_discipline and r.kind = 'pr'
      and r.surface = 'outdoor';
    if v_record.mark is null then
      raise exception 'no personal best known for this starter' using errcode = 'FT050';
    end if;
  end if;

  delete from manager_joker_plays
  where league_id = p_league and user_id = v_uid and competition_id = p_competition;
  insert into manager_joker_plays (league_id, user_id, competition_id, kind, athlete_id, discipline,
                                   record_mark, record_value)
  values (p_league, v_uid, p_competition, p_kind, p_athlete, v_discipline, v_record.mark,
          v_record.mark_value);
end $$;

create or replace function manager_starter_records(p_league uuid, p_competition uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'athlete_id', s.athlete_id, 'discipline', s.discipline,
             'mark', r.mark, 'value', r.mark_value, 'unit', coalesce(d.unit, 'time'))
           order by s.n)
    from manager_lineups l
    cross join lateral (
      select u.athlete_id, u.n,
             private.manager_starter_discipline(p_league, p_competition, v_uid, u.athlete_id)
               as discipline
      from unnest(l.athlete_ids) with ordinality as u(athlete_id, n)) s
    left join disciplines d on d.name = s.discipline
    left join athlete_records r
      on r.athlete_id = s.athlete_id and r.discipline = s.discipline and r.kind = 'pr' and r.surface = 'outdoor'
    where l.league_id = p_league and l.competition_id = p_competition and l.user_id = v_uid),
    '[]'::jsonb);
end $$;

-- 10. A merge moves the records with their surface, and the World Athletics link when the athlete
-- kept has none. As in 20261130100000_athlete_import_merge_delete.sql (the body became
-- private.merge_athlete in 20261218190000_athlete_race_counts.sql).
create or replace function private.merge_athlete(p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_from athletes;
  v_into athletes;
begin
  if not is_admin() then
    raise exception 'only an admin can merge athletes' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'an athlete cannot be merged into themselves' using errcode = '22023';
  end if;
  select * into v_from from athletes where id = p_from for update;
  select * into v_into from athletes where id = p_into for update;
  if v_from.id is null or v_into.id is null then
    raise exception 'unknown athlete' using errcode = 'P0002';
  end if;
  if exists (select 1 from private.athlete_merge_conflicts(p_from, p_into)) then
    raise exception 'the two athletes meet in the same event or team' using errcode = '23503';
  end if;

  alter table predictions disable trigger trg_prediction_lock;
  alter table manager_lineups disable trigger trg_manager_lineup_lock;
  alter table manager_lineup_entries disable trigger trg_manager_lineup_entry_lock;

  -- The athlete first (the start lists below add disciplines of their own): the disciplines
  -- and competitions they did not have, the records (a verified one wins).
  insert into athlete_disciplines (athlete_id, discipline, is_primary)
  select p_into, d.discipline,
         d.is_primary and not exists (select 1 from athlete_disciplines k
                                      where k.athlete_id = p_into and k.is_primary)
  from athlete_disciplines d where d.athlete_id = p_from
  on conflict (athlete_id, discipline) do nothing;
  insert into competition_athletes (competition_id, athlete_id)
  select competition_id, p_into from competition_athletes where athlete_id = p_from
  on conflict do nothing;
  insert into athlete_records (athlete_id, discipline, kind, surface, mark, mark_value,
                               record_date, meeting_name, verified, source)
  select p_into, discipline, kind, surface, mark, mark_value, record_date, meeting_name, verified,
         source
  from athlete_records where athlete_id = p_from
  on conflict (athlete_id, discipline, kind, surface) do update
    set mark = excluded.mark, mark_value = excluded.mark_value, record_date = excluded.record_date,
        meeting_name = excluded.meeting_name, verified = true, source = excluded.source
    where not athlete_records.verified and excluded.verified;

  -- Start lists: the athlete kept is entered where the duplicate was, what points to these
  -- entries follows, then the duplicate's entries go.
  insert into entries (event_id, athlete_id, season_best)
  select event_id, p_into, season_best from entries where athlete_id = p_from;
  update results set athlete_id = p_into where athlete_id = p_from;
  update event_performances set athlete_id = p_into where athlete_id = p_from;
  update predictions
     set p1 = case when p1 = p_from then p_into else p1 end,
         p2 = case when p2 = p_from then p_into else p2 end,
         p3 = case when p3 = p_from then p_into else p3 end
   where p_from in (p1, p2, p3);
  update frenchtrack_picks
     set p1 = case when p1 = p_from then p_into else p1 end,
         p2 = case when p2 = p_from then p_into else p2 end,
         p3 = case when p3 = p_from then p_into else p3 end
   where p_from in (p1, p2, p3);
  delete from entries where athlete_id = p_from;
  delete from event_odds o where o.athlete_id = p_from
    and exists (select 1 from event_odds k where k.event_id = o.event_id and k.athlete_id = p_into);
  update event_odds set athlete_id = p_into where athlete_id = p_from;
  update bonus_answers set answer = p_into::text where answer = p_from::text;
  update bonus_questions set correct_answer = p_into::text where correct_answer = p_from::text;

  -- The Wikidata link, the birth date and the Manager price when the athlete kept has none.
  if v_into.wikidata_id is null and v_from.wikidata_id is not null then
    update athletes set wikidata_id = null, wikidata_status = 'unknown' where id = p_from;
    update athletes
       set wikidata_id = v_from.wikidata_id, wikidata_status = 'linked',
           wikipedia_url = coalesce(wikipedia_url, v_from.wikipedia_url)
     where id = p_into;
  end if;
  -- The World Athletics link too (#1392).
  if v_into.world_athletics_id is null and v_from.world_athletics_id is not null then
    update athletes set world_athletics_id = null, world_athletics_status = 'unknown'
     where id = p_from;
    update athletes
       set world_athletics_id = v_from.world_athletics_id, world_athletics_status = 'linked'
     where id = p_into;
  end if;
  update athletes
     set birth_date = coalesce(birth_date, v_from.birth_date),
         manager_price = coalesce(manager_price, v_from.manager_price)
   where id = p_into;

  -- French Track Manager.
  update manager_awards set athlete_id = p_into where athlete_id = p_from;
  delete from manager_bids b where b.athlete_id = p_from
    and exists (select 1 from manager_bids k where k.league_id = b.league_id
                and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_bids set athlete_id = p_into where athlete_id = p_from;
  delete from manager_drafts b where b.athlete_id = p_from
    and exists (select 1 from manager_drafts k where k.league_id = b.league_id
                and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_drafts set athlete_id = p_into where athlete_id = p_from;
  delete from manager_round_bids b where b.athlete_id = p_from
    and exists (select 1 from manager_round_bids k where k.league_id = b.league_id
                and k.round = b.round and k.user_id = b.user_id and k.athlete_id = p_into);
  update manager_round_bids set athlete_id = p_into where athlete_id = p_from;
  update manager_lineups set athlete_ids = array_replace(athlete_ids, p_from, p_into)
   where p_from = any (athlete_ids);
  update manager_lineup_entries set athlete_id = p_into where athlete_id = p_from;
  update manager_lineup_entries set substitute_id = p_into where substitute_id = p_from;
  update manager_joker_plays set athlete_id = p_into where athlete_id = p_from;
  update manager_joker_plays set replaced_id = p_into where replaced_id = p_from;
  update manager_express_transfers set out_id = p_into where out_id = p_from;
  update manager_express_transfers set in_id = p_into where in_id = p_from;
  update manager_scores
     set athletes = replace(athletes::text, p_from::text, p_into::text)::jsonb
   where athletes::text like '%' || p_from::text || '%';
  update manager_honours
     set players = replace(players::text, p_from::text, p_into::text)::jsonb
   where players::text like '%' || p_from::text || '%';

  alter table predictions enable trigger trg_prediction_lock;
  alter table manager_lineups enable trigger trg_manager_lineup_lock;
  alter table manager_lineup_entries enable trigger trg_manager_lineup_entry_lock;

  delete from athletes where id = p_from;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('action', 'merge', 'athlete', p_from, 'name', v_from.name,
                       'into', p_into, 'into_name', v_into.name));
  return v_into.slug;
end $$;
