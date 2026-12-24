-- #1315: the pseudo setter of the FrenchTrack account no longer takes any player or demo account:
-- only an account of the team (is_admin) can be chosen, like in the rewards page.
create or replace function admin_set_trophy_witness(p_pseudo text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not is_admin() then
    raise exception 'only an admin sets the trophy settings' using errcode = '42501';
  end if;
  if coalesce(btrim(p_pseudo), '') = '' then
    update trophy_settings set witness_id = null where id;
    return 'cleared';
  end if;
  select id into v_user from profiles
  where lower(pseudo) = lower(btrim(p_pseudo)) and is_admin;
  if v_user is null then
    return 'unknown';
  end if;
  update trophy_settings set witness_id = v_user where id;
  return 'saved';
end $$;
