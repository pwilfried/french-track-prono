-- #2673: since #1327 the official league may belong to a player, but it is run by the team. As long
-- as it is official, its creator removes nobody, does not hand it over and does not delete it; an
-- admin of the app who owns it still does, and the creator again once the status is gone.
-- - « Annuler » a naming (#1326) once the league is official: FT070, as admin_set_league_admin()
--   refuses it (FT135);
-- - the account of its creator deleted: it goes to the oldest member present, as any other league;
--   without one, to the first admin of the app instead of being deleted.
-- Error codes: those of each function; FT138 the creator does not leave the official league.

-- The caller created the league and runs it.
create function private.runs_league(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from leagues where id = p_league and owner_id = auth.uid()
                 and (not is_official or is_admin()))
$$;
revoke execute on function private.runs_league(uuid) from public, anon, authenticated;

-- As in 20261129130000_league_departures.sql, with the official league.
create or replace function leave_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from leagues where id = p_league and owner_id = auth.uid()) then
    if not private.runs_league(p_league) then
      raise exception 'the official league stays' using errcode = 'FT138';
    end if;
    if exists (select 1 from league_members where league_id = p_league and user_id <> auth.uid()) then
      raise exception 'hand the league over first' using errcode = '2BP01';
    end if;
    delete from leagues where id = p_league;
  else
    perform private.mark_league_departure(p_league, auth.uid(), false);
  end if;
end $$;

-- As in 20261129130000_league_departures.sql, with private.runs_league().
create or replace function remove_league_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.runs_league(p_league) then
    raise exception 'only the creator removes a member' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'the creator cannot be removed' using errcode = '2BP01';
  end if;
  if not exists (select 1 from league_members where league_id = p_league and user_id = p_user) then
    raise exception 'unknown member' using errcode = 'P0002';
  end if;
  perform private.mark_league_departure(p_league, p_user, true);
end $$;

-- As in 20261107230000_league_rules.sql, with private.runs_league().
create or replace function transfer_league(p_league uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not private.runs_league(p_league) then
    raise exception 'only the owner can hand the league over' using errcode = '42501';
  end if;
  if p_new_owner = auth.uid()
     or not exists (select 1 from league_members where league_id = p_league and user_id = p_new_owner) then
    raise exception 'unknown member' using errcode = 'P0002';
  end if;
  perform private.hand_league_over(p_league, auth.uid(), p_new_owner);
end $$;

-- As in 20261226191326_league_admin.sql, never on the official league.
create or replace function private.undo_league_admin(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid := (v.payload ->> 'league')::uuid;
  v_former uuid := (v.payload ->> 'former')::uuid;
  v_named uuid := (v.payload ->> 'player')::uuid;
begin
  perform 1 from leagues where id = v_league and owner_id = v_named and not is_official for update;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform 1 from league_memberships
  where league_id = v_league and user_id = v_former and left_at is null for update;
  if not found then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  perform private.hand_league_over(v_league, v_named, v_former);
  perform private.log_admin_change('moderate_league', null,
    v.payload || jsonb_build_object('action', 'undo_name_admin'), v.after, v.before, false);
end $$;

-- As in 20261109010000_player_moderation.sql, with the official league.
create or replace function private.delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league leagues;
  v_heir uuid;
begin
  for v_league in select * from leagues where owner_id = p_user loop
    select user_id into v_heir from league_members
    where league_id = v_league.id and user_id <> p_user
    order by joined_at, user_id limit 1;
    if v_heir is null and v_league.is_official then
      select id into v_heir from profiles
      where is_admin and id <> p_user order by created_at, id limit 1;
      if v_heir is not null then
        -- Back after an absence, as in enter_league(): the events locked meanwhile do not count.
        insert into league_member_absences (league_id, user_id, left_at, back_at)
        select league_id, user_id, left_at, now() from league_memberships
        where league_id = v_league.id and user_id = v_heir;
        insert into league_memberships (league_id, user_id) values (v_league.id, v_heir)
        on conflict (league_id, user_id) do update set left_at = null, removed = false;
      end if;
    end if;
    if v_heir is null then
      delete from leagues where id = v_league.id;
    else
      perform private.hand_league_over(v_league.id, p_user, v_heir);
    end if;
  end loop;
  delete from auth.users where id = p_user;
end $$;
