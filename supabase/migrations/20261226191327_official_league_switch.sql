-- #1327: the admin chooses the official league from its file in the back-office (mock-up
-- boards/1323); until now only private.create_official_league() made one.
-- - one at a time (leagues_one_official): the former one loses the status in the same action;
-- - a public league, not closed; the league that loses the status keeps every member, and the limit
--   of the public leagues (200) counts again for the newcomers (enter_league reads is_official);
-- - one line of the Historique, undone by admin_undo_action;
-- - its creator may now be a player: they no longer close nor open again the official league.
-- Error codes: 42501 not an admin, P0002 unknown league, 22023 neither on nor off, FT137 private or
-- closed league; those of admin_undo_action (FT068 to FT070).

-- 1. The list, as in 20261226191326_league_admin.sql, with `is_official` ----------------------------

drop function admin_list_leagues();

create function admin_list_leagues()
returns table (league_id uuid, name text, is_public boolean, owner text,
               created_at timestamptz, member_count bigint, report_count bigint,
               competitions text[], owner_idle boolean, is_official boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin lists leagues' using errcode = '42501';
  end if;
  return query
  select l.id, l.name, l.is_public, p.pseudo, l.created_at,
         (select count(*) from league_members m where m.league_id = l.id),
         (select count(*) from league_reports r where r.league_id = l.id),
         coalesce((select array_agg(c.name order by c.starts_on)
                   from league_competitions lc join competitions c on c.id = lc.competition_id
                   where lc.league_id = l.id), '{}'),
         not l.is_official
           and l.owner_id not in (select a from private.active_players(now() - interval '30 days',
                                                                       'infinity') a),
         l.is_official
  from leagues l
  left join profiles p on p.id = l.owner_id
  order by l.created_at desc, l.id;
end $$;
revoke execute on function admin_list_leagues() from public, anon;
grant execute on function admin_list_leagues() to authenticated;

-- 2. The switch -------------------------------------------------------------------------------------

-- One change at a time, two admins included; returns the official league, or null.
create function private.lock_official_league() returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('official_league'));
  return (select id from leagues where is_official);
end $$;
revoke execute on function private.lock_official_league() from public, anon, authenticated;

-- The status goes to this league, or to none. False, nothing changed, when it cannot take it:
-- deleted, private or closed.
create function private.move_official_league(p_to uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_to is not null then
    perform 1 from leagues where id = p_to and is_public and closed_at is null for update;
    if not found then
      return false;
    end if;
  end if;
  update leagues set is_official = false where is_official;
  update leagues set is_official = true where id = p_to;
  return true;
end $$;
revoke execute on function private.move_official_league(uuid) from public, anon, authenticated;

-- Returns the line of the Historique, for « Annuler », and the name of the league that lost the
-- status to this one; null when nothing had to change (a second tap).
create function admin_set_official_league(p_league uuid, p_official boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_former uuid;
  v_former_name text;
  v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin chooses the official league' using errcode = '42501';
  end if;
  if p_official is null then
    raise exception 'on or off' using errcode = '22023';
  end if;
  v_former := private.lock_official_league();
  select name into v_name from leagues where id = p_league;
  if not found then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if p_official = (v_former is not distinct from p_league) then
    return null;
  end if;
  select name into v_former_name from leagues where id = v_former;
  if not private.move_official_league(case when p_official then p_league end) then
    raise exception 'private or closed league' using errcode = 'FT137';
  end if;
  insert into admin_actions (admin_id, action, payload, before, after, reversible)
  values (auth.uid(), 'moderate_league',
          jsonb_build_object('action', 'set_official', 'league', p_league, 'name', v_name,
            'official', p_official, 'former', v_former),
          jsonb_build_object('official_league', v_former_name),
          jsonb_build_object('official_league', case when p_official then v_name end), true)
  returning id into v_line;
  return jsonb_build_object('line', v_line,
                            'former', case when p_official then v_former_name end);
end $$;
revoke execute on function admin_set_official_league(uuid, boolean) from public, anon;
grant execute on function admin_set_official_league(uuid, boolean) to authenticated;

-- « Annuler »: only while the status is where the line put it, and the former league can take it
-- back (FT070 otherwise).
create function private.undo_official_league(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_after uuid := case when (v.payload ->> 'official')::boolean
                       then (v.payload ->> 'league')::uuid end;
begin
  if private.lock_official_league() is distinct from v_after
     or not private.move_official_league((v.payload ->> 'former')::uuid) then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.log_admin_change('moderate_league', null,
    v.payload || jsonb_build_object('action', 'undo_set_official'), v.after, v.before, false);
end $$;
revoke execute on function private.undo_official_league(admin_actions)
  from public, anon, authenticated;

-- 3. admin_undo_action and private.league_admin_check, rewritten from their current definitions: a
-- passage not found stops the migration.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['admin_undo_action(uuid)',
          'perform private.undo_league_admin(v);',
          'perform private.undo_league_admin(v);
      elsif v.payload ->> ''action'' = ''set_official'' then
        perform private.undo_official_league(v);'],
    -- The official league belongs to the team: closed and opened again by an admin only.
    array['private.league_admin_check(uuid)',
          'if v_owner <> auth.uid() and not is_admin() then',
          'if not is_admin() and (v_owner <> auth.uid()
     or (select is_official from leagues where id = p_league)) then']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %', v_change[1];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
