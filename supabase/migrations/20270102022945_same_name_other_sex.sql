-- #2945: a man and a woman of the same name are two athletes. They blocked the whole program of a
-- start list PDF that names both. Two athletes of the same sex, or one whose sex is not known (X, a
-- mixed event), and an athlete and a team are still compared by name. The same rule is isSameAthlete
-- (src/domain/same-athlete.ts), held by the contract test of the program import.

-- As in 20261228192919_relay_teams_by_sex.sql, one line added to the comparison.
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
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100
     or p_source is null or p_source not in ('meeting_import', 'start_list', 'program_pdf',
                                               'national_selection') then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g');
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
      cross join lateral (
        select regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g') = v_key as same_name
      ) n
      where case when v_team and a.kind = 'team'
        then a.gender = v_gender and (n.same_name or a.country_code = v_country)
        else n.same_name and (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
          and (v_team or a.kind = 'team' or 'X' in (v_gender, a.gender) or a.gender = v_gender)
      end
    ) then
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
