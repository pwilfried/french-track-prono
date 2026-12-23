-- #2075: saving a meeting import is all or nothing. One call creates the athletes the admin
-- confirmed, keeps the name variants and saves the meeting, in the one transaction of the call:
-- when a step fails (duplicate athlete, unknown meeting, a start list over results…), nothing of
-- the import stays. An entry or a record names an athlete of the catalogue ({"athlete": uuid}) or
-- one created by this call ({"new": index of p_athletes}). Admin only, checked in the database by
-- each step (admin_create_athletes, admin_add_athlete_name_variants, admin_save_race_meeting).
create function admin_import_race_meeting(p_meeting uuid, p_name text, p_held_on date,
                                          p_level text, p_kind text, p_entries jsonb,
                                          p_records jsonb, p_athletes jsonb, p_variants jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_athletes jsonb := coalesce(p_athletes, '[]');
  v_variants jsonb := coalesce(p_variants, '[]');
  v_records jsonb := coalesce(p_records, '[]');
  made jsonb := '[]';
  v_entries jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin imports a meeting' using errcode = '42501';
  end if;
  if jsonb_typeof(v_athletes) <> 'array' or jsonb_typeof(v_variants) <> 'array'
     or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(v_records) <> 'array' then
    raise exception 'invalid meeting' using errcode = '22023';
  end if;

  if jsonb_array_length(v_athletes) > 0 then
    made := admin_create_athletes(v_athletes);
  end if;
  if jsonb_array_length(v_variants) > 0 then
    perform admin_add_athlete_name_variants(v_variants);
  end if;

  -- {"new": i} becomes the athlete created for line i; an index created by no one names no one,
  -- and admin_save_race_meeting skips an unknown athlete.
  select coalesce(jsonb_agg(case when e ? 'new'
                                 then (e - 'new') || jsonb_build_object('athlete', m ->> 'athlete')
                                 else e end), '[]')
  into v_entries
  from jsonb_array_elements(p_entries) e
  left join jsonb_array_elements(made) m on e ? 'new' and m ->> 'index' = e ->> 'new';
  select coalesce(jsonb_agg(case when r ? 'new'
                                 then (r - 'new') || jsonb_build_object('athlete', m ->> 'athlete')
                                 else r end), '[]')
  into v_records
  from jsonb_array_elements(v_records) r
  left join jsonb_array_elements(made) m on r ? 'new' and m ->> 'index' = r ->> 'new';

  return admin_save_race_meeting(p_meeting, p_name, p_held_on, p_level, p_kind, v_entries,
                                 v_records);
end $$;

revoke execute on function admin_import_race_meeting(uuid, text, date, text, text, jsonb, jsonb,
                                                     jsonb, jsonb) from public, anon;
grant execute on function admin_import_race_meeting(uuid, text, date, text, text, jsonb, jsonb,
                                                    jsonb, jsonb) to authenticated;
