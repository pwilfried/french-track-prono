-- #3081: a championship with more than 100 new athletes was refused by the program import.
--
-- - admin_create_athletes takes up to 1,000 athletes from a program PDF, still 100 from the other
--   imports. The app says so in the preview (MAX_PROGRAM_ATHLETES, src/domain/program-plan.ts).
-- - It compared each new name with every athlete of the catalogue: several seconds for a
--   championship, out of the 8 s of a request. An index now finds the name.

-- The name as the catalogue compares it: no accents, lower case, letters and digits only. An index
-- needs an immutable function: only extensions.unaccent is declared stable, because its dictionary
-- could be edited, which nothing here does. Whoever edits it reindexes athletes_name_key.
create function private.athlete_name_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(extensions.unaccent(p_name)), '[^a-z0-9]', '', 'g')
$$;
revoke execute on function private.athlete_name_key(text) from public, anon, authenticated;
-- The index computes the key with the rights of the one who writes the athlete.
grant execute on function private.athlete_name_key(text) to service_role;

-- Not unique: a man and a woman, or two athletes born on different days, may share a name.
create index athletes_name_key on athletes (private.athlete_name_key(name));

-- As in 20270102022945_same_name_other_sex.sql, the limit and the search apart.
CREATE OR REPLACE FUNCTION public.admin_create_athletes(p_athletes jsonb, p_source text DEFAULT 'meeting_import'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_team boolean;
  v_most int := case p_source when 'program_pdf' then 1000 else 100 end;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and v_most
     or p_source is null or p_source not in ('meeting_import', 'start_list', 'program_pdf',
                                               'national_selection') then
    raise exception 'between 1 and % athletes', v_most using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := private.athlete_name_key(v_name);
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    v_team := coalesce((item ->> 'team')::boolean, false);
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120 or v_key = ''
       or v_name ~ '[<>[:cntrl:]]' or v_country !~ '^[A-Z]{3}$'
       or v_gender is null or v_gender not in ('F', 'M', 'X')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      where private.athlete_name_key(a.name) = v_key
        and case when v_team and a.kind = 'team' then a.gender = v_gender
              else (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
                and (v_team or a.kind = 'team' or 'X' in (v_gender, a.gender) or a.gender = v_gender)
            end
    ) or (v_team and exists (
      select 1 from athletes a
      where a.kind = 'team' and a.gender = v_gender and a.country_code = v_country
    )) then
      raise exception 'athlete already in the catalogue' using errcode = '23505';
    end if;
    candidate := base;
    n := 1;
    while exists (select 1 from athletes where slug = candidate) loop
      n := n + 1;
      candidate := base || '-' || n;
    end loop;
    insert into athletes (slug, name, country_code, gender, birth_date, kind)
    values (candidate, v_name, v_country, v_gender, v_birth,
            case when v_team then 'team' else 'athlete' end::athlete_kind)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'index', (item ->> 'index')::int, 'athlete', new_id, 'slug', candidate));
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', p_source));
  return made;
end $function$;
revoke execute on function admin_create_athletes(jsonb, text) from public, anon;
grant execute on function admin_create_athletes(jsonb, text) to authenticated;
