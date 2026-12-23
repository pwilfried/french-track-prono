-- #2184: undoing a club merge puts the merged club back with its SIREN. When another club took
-- that SIREN since (the official list loaded again), the insert raised unique_violation, which
-- admin_undo_action reads as FT069 « already undone ». It is now FT070 « changed since »; FT069
-- stays the answer for two undos at once (the second one meets the first's club id or log line).

create or replace function private.undo_club_line(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_club uuid := (v.payload ->> 'club')::uuid;
  v_into uuid := (v.payload ->> 'into')::uuid;
  r jsonb := v.payload -> 'restore';
  v_name text := v.payload ->> 'name';
  v_constraint text;
begin
  if v.payload ->> 'action' = 'validate' then
    if not (select validated from clubs where id = v_club) is true then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    update clubs set validated = false where id = v_club;
    perform private.log_admin_change('moderate_club', null,
      jsonb_build_object('club', v_club, 'name', v_name, 'action', 'undo_validate'),
      null, null, false);
  elsif v.payload ->> 'action' = 'merge' then
    if exists (select 1 from clubs where id = v_club) or not exists (select 1 from clubs where id = v_into)
       or exists (select 1 from clubs where siren = r ->> 'siren') then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    begin
      insert into clubs (id, name, city, department, siren, source, validated, edited, created_by,
                         created_at)
      values (v_club, v_name, r ->> 'city', r ->> 'department', r ->> 'siren', r ->> 'source',
              (r ->> 'validated')::boolean, (r ->> 'edited')::boolean,
              nullif(r ->> 'created_by', '')::uuid, (r ->> 'created_at')::timestamptz);
    exception when unique_violation then
      -- An import that takes the SIREN while the undo runs: changed since, not already undone.
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'clubs_siren_key' then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      raise;
    end;
    update profiles set club_id = v_club
    where club_id = v_into and id in (select (j #>> '{}')::uuid from jsonb_array_elements(v.payload -> 'moved') j);
    -- The notice « your club already existed » is withdrawn if the player has not read it.
    delete from club_notices
    where kind = 'merged' and seen_at is null and club_name = v_name
      and new_name = v.payload ->> 'into_name'
      and profile_id in (select (j #>> '{}')::uuid from jsonb_array_elements(v.payload -> 'moved') j);
    perform private.log_admin_change('moderate_club', null,
      jsonb_build_object('club', v_club, 'name', v_name, 'action', 'undo_merge', 'into', v_into),
      null, null, false);
  else
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
end $$;
revoke execute on function private.undo_club_line(admin_actions) from public, anon, authenticated;
