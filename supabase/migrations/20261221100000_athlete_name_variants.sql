-- #1914: a name read in a meeting file that the admin confirmed as an athlete of the catalogue
-- (« Ines Valadie » is Inès Valadier) is kept as a variant of the name, so the next import links
-- it by itself. Admin only, 1 to 100 per call, names bounded; the same variant twice is one.
create table athlete_name_variants (
  athlete_id uuid not null references athletes (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 120),
  created_at timestamptz not null default now(),
  primary key (athlete_id, name)
);

alter table athlete_name_variants enable row level security;
create policy athlete_name_variants_admin_read on athlete_name_variants
  for select to authenticated using (is_admin());
revoke all on athlete_name_variants from public, anon;
grant select on athlete_name_variants to authenticated;

create function admin_add_athlete_name_variants(p_variants jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  v_name text;
  v_athlete uuid;
  added int := 0;
begin
  if not is_admin() then
    raise exception 'only an admin can add a name variant' using errcode = '42501';
  end if;
  if jsonb_typeof(p_variants) is distinct from 'array'
     or jsonb_array_length(p_variants) not between 1 and 100 then
    raise exception 'between 1 and 100 variants' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_variants) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_athlete := (item ->> 'athlete')::uuid;
    if v_name is null or char_length(v_name) not between 2 and 120
       or not exists (select 1 from athletes where id = v_athlete) then
      raise exception 'invalid variant' using errcode = '22023';
    end if;
    insert into athlete_name_variants (athlete_id, name) values (v_athlete, v_name)
    on conflict do nothing;
    added := added + 1;
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('name_variants', added, 'source', 'meeting_import'));
  return added;
end $$;

revoke execute on function admin_add_athlete_name_variants(jsonb) from public, anon;
grant execute on function admin_add_athlete_name_variants(jsonb) to authenticated;
