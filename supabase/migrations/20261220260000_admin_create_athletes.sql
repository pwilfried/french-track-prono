-- #1914: the admin creates the unknown athletes of a meeting import, one by one or all together.
-- Admin only; at most 100 at a time; a name already in the catalogue (same letters without accents,
-- case or punctuation, and a birth date that is the same or unknown on either side) is refused,
-- never made into a second athlete. The whole batch is written or none. Each batch goes to the
-- Historique. Athletes are created without a price: the queue of #1923 proposes them next.
create function admin_create_athletes(p_athletes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  base text;
  candidate text;
  n int;
  new_id uuid;
  made jsonb := '[]'::jsonb;
  v_name text;
  v_country text;
  v_gender text;
  v_birth date;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100 then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120
       or v_country !~ '^[A-Z]{3}$' or v_gender not in ('F', 'M')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      where regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g')
            = regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g')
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
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', 'meeting_import'));
  return made;
end $$;

revoke execute on function admin_create_athletes(jsonb) from public, anon;
grant execute on function admin_create_athletes(jsonb) to authenticated;
