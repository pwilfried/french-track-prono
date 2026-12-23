-- #2183: the start list paste of an event creates its new athletes through the checks of
-- admin_create_athletes (bounded name, no « < », « > » or control character, valid slug, at most
-- 100, duplicates refused, one line in the Historique) and saves the start list in the same call:
-- a refusal anywhere (duplicate, an athlete of the result left out…) leaves no new athlete.
--
-- admin_create_athletes also refuses, as invalid, a name whose normalized form is empty (no Latin
-- letter or digit): two such names reduced to the same '' were refused as duplicates. It takes the
-- source of the batch for its Historique line, and the gender X of a mixed event.

drop function admin_create_athletes(jsonb);

create function admin_create_athletes(p_athletes jsonb, p_source text default 'meeting_import')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  base text;
  candidate text;
  n int;
  new_id uuid;
  made jsonb := '[]'::jsonb;
  v_name text;
  v_key text;
  v_country text;
  v_gender text;
  v_birth date;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100
     or p_source is null or p_source not in ('meeting_import', 'start_list') then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g');
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120 or v_key = ''
       or v_name ~ '[<>[:cntrl:]]' or v_country !~ '^[A-Z]{3}$'
       or v_gender is null or v_gender not in ('F', 'M', 'X')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      where regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g') = v_key
        and (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
    ) then
      raise exception 'athlete already in the catalogue' using errcode = '23505';
    end if;
    candidate := base;
    n := 1;
    while exists (select 1 from athletes where slug = candidate) loop
      n := n + 1;
      candidate := base || '-' || n;
    end loop;
    insert into athletes (slug, name, country_code, gender, birth_date)
    values (candidate, v_name, v_country, v_gender, v_birth)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'index', (item ->> 'index')::int, 'athlete', new_id, 'slug', candidate));
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', p_source));
  return made;
end $$;

revoke execute on function admin_create_athletes(jsonb, text) from public, anon;
grant execute on function admin_create_athletes(jsonb, text) to authenticated;

-- Applies a pasted start list. A line names an athlete of the catalogue ({"athlete_id": uuid}) or
-- one created by this call ({"new": index of p_athletes}), with its season best. The new athletes
-- ({index, name, country, slug}) take the gender of the event; each is on exactly one line.
create function admin_import_start_list(p_event uuid, p_entries jsonb, p_athletes jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_athletes jsonb := coalesce(p_athletes, '[]');
  v_gender text;
  made jsonb := '[]';
  v_entries jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin imports a start list' using errcode = '42501';
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(v_athletes) <> 'array'
     or (select count(distinct e ->> 'new') from jsonb_array_elements(p_entries) e where e ? 'new')
        <> jsonb_array_length(v_athletes) then
    raise exception 'invalid start list' using errcode = '22023';
  end if;
  select gender into v_gender from events where id = p_event;
  if not found then
    raise exception 'unknown event' using errcode = 'P0002';
  end if;

  if jsonb_array_length(v_athletes) > 0 then
    made := admin_create_athletes(
      (select jsonb_agg(a || jsonb_build_object('gender', v_gender))
       from jsonb_array_elements(v_athletes) a),
      'start_list');
  end if;

  select coalesce(jsonb_agg(case when x.e ? 'new'
                                 then jsonb_build_object('athlete_id', m ->> 'athlete',
                                                         'season_best', x.e -> 'season_best')
                                 else x.e end order by x.ord), '[]')
  into v_entries
  from jsonb_array_elements(p_entries) with ordinality as x(e, ord)
  left join jsonb_array_elements(made) m on x.e ? 'new' and m ->> 'index' = x.e ->> 'new';
  if exists (select 1 from jsonb_array_elements(v_entries) e
             where nullif(e ->> 'athlete_id', '') is null) then
    raise exception 'invalid start list' using errcode = '22023';
  end if;

  perform set_start_list(p_event, v_entries);
end $$;

revoke execute on function admin_import_start_list(uuid, jsonb, jsonb) from public, anon;
grant execute on function admin_import_start_list(uuid, jsonb, jsonb) to authenticated;
