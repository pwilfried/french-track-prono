-- #2054: the club file undoes a validation or a merge, and lists the merges made into a club.
-- A merge now keeps what it needs to be undone (the club as it was, the players it moved) and a
-- validation keeps the value before; both are reversible lines of the admin log (#1299), undone
-- from the club file or from the Historique. Error codes as admin_undo_action: FT068 not
-- reversible, FT069 already undone, FT070 changed since; 42501 not an admin, P0002 unknown.

create or replace function admin_validate_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_was boolean;
begin
  if not is_admin() then
    raise exception 'only an admin manages clubs' using errcode = '42501';
  end if;
  select validated into v_was from clubs where id = p_club for update;
  if not found then
    raise exception 'unknown club' using errcode = 'P0002';
  end if;
  update clubs set validated = true where id = p_club returning name into v_name;
  perform private.log_admin_change('moderate_club', null,
    jsonb_build_object('club', p_club, 'name', v_name, 'action', 'validate'),
    jsonb_build_object('validated', v_was), jsonb_build_object('validated', true),
    not v_was);
end $$;

create or replace function admin_merge_club(p_from uuid, p_into uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_from clubs;
  v_into_name text;
  v_players jsonb;
  v_moved int;
begin
  if not is_admin() then
    raise exception 'only an admin manages clubs' using errcode = '42501';
  end if;
  if p_from = p_into then
    raise exception 'a club cannot be merged into itself' using errcode = '22023';
  end if;
  select * into v_from from clubs where id = p_from for update;
  select name into v_into_name from clubs where id = p_into for update;
  if v_from.id is null or v_into_name is null then
    raise exception 'unknown club' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(p.id), '[]') into v_players from profiles p where p.club_id = p_from;
  -- The club kept is the reference: merging into it validates it (players see it again).
  update clubs set validated = true where id = p_into and not validated;
  insert into club_notices (profile_id, kind, club_name, new_name)
  select p.id, 'merged', v_from.name, v_into_name from profiles p where p.club_id = p_from;
  update profiles set club_id = p_into where club_id = p_from;
  get diagnostics v_moved = row_count;
  -- No player is left on it: the delete trigger writes no « removed » notice.
  delete from clubs where id = p_from;
  perform private.log_admin_change('moderate_club', null,
    jsonb_build_object('club', p_from, 'name', v_from.name, 'action', 'merge', 'into', p_into,
                       'into_name', v_into_name, 'players', v_moved, 'moved', v_players,
                       'restore', jsonb_build_object('city', v_from.city,
                         'department', v_from.department, 'siren', v_from.siren,
                         'source', v_from.source, 'validated', v_from.validated,
                         'edited', v_from.edited, 'created_by', v_from.created_by,
                         'created_at', v_from.created_at)),
    jsonb_build_object('club', v_from.name), jsonb_build_object('club', v_into_name), true);
  return v_moved;
end $$;

-- The undo of a club line, called by admin_undo_action: puts back the validation, or the merged club
-- and its players (those still on the club kept, who did not leave it since).
create function private.undo_club_line(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_club uuid := (v.payload ->> 'club')::uuid;
  v_into uuid := (v.payload ->> 'into')::uuid;
  r jsonb := v.payload -> 'restore';
  v_name text := v.payload ->> 'name';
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
    if exists (select 1 from clubs where id = v_club) or not exists (select 1 from clubs where id = v_into) then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
    insert into clubs (id, name, city, department, siren, source, validated, edited, created_by,
                       created_at)
    values (v_club, v_name, r ->> 'city', r ->> 'department', r ->> 'siren', r ->> 'source',
            (r ->> 'validated')::boolean, (r ->> 'edited')::boolean,
            nullif(r ->> 'created_by', '')::uuid, (r ->> 'created_at')::timestamptz);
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

create or replace function admin_undo_action(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v admin_actions;
  v_key text;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select * into v from admin_actions where id = p_id;
  if not found then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  if not v.reversible or v.before is null or v.after is null then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  if exists (select 1 from admin_actions where undoes = p_id) then
    raise exception 'already undone' using errcode = 'FT069';
  end if;
  select k into v_key from jsonb_object_keys(v.before) k limit 1;
  perform set_config('ftp.undoes', p_id::text, true);
  case v.action
    when 'set_rule' then
      if (select value from scoring_rules where key = v_key)
         is distinct from (v.after ->> v_key)::numeric then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform admin_set_scoring_rule(v_key, (v.before ->> v_key)::numeric);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    when 'moderate_club' then
      perform private.undo_club_line(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  -- Two undos at once: the second one finds the first.
  raise exception 'already undone' using errcode = 'FT069';
end $$;

-- Undoes the last validation or merge of a club that nobody undid: what the club file's « Annuler »
-- calls (the file knows the club, not the line).
create function admin_undo_club_change(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select a.id into v_line from admin_actions a
  where a.action = 'moderate_club' and a.reversible and a.payload ->> 'club' = p_club::text
    and not exists (select 1 from admin_actions u where u.undoes = a.id)
  order by a.at desc limit 1;
  if v_line is null then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  perform admin_undo_action(v_line);
end $$;

-- The merges made into a club, newest first, those nobody undid.
create function admin_club_merges(p_club uuid)
returns table (id uuid, at timestamptz, name text, players int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin manages clubs' using errcode = '42501';
  end if;
  return query
  select a.id, a.at, a.payload ->> 'name', (a.payload ->> 'players')::int
  from admin_actions a
  where a.action = 'moderate_club' and a.payload ->> 'action' = 'merge'
    and a.payload ->> 'into' = p_club::text
    and not exists (select 1 from admin_actions u where u.undoes = a.id)
  order by a.at desc
  limit 20;
end $$;

revoke execute on function admin_undo_club_change(uuid) from public, anon;
revoke execute on function admin_club_merges(uuid) from public, anon;
grant execute on function admin_undo_club_change(uuid) to authenticated;
grant execute on function admin_club_merges(uuid) to authenticated;
