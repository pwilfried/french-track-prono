-- #1213: the back-office moderates the Manager leagues and renames an offensive pseudo.
--   Manager  every Manager league with its state (mercato: round under way and its close; season
--            under way; over), its participants (team size, budget left); the admin renames a
--            league, removes a participant (never its creator), deletes a league (everything goes
--            with it, by the foreign keys). Logged as `moderate_league`, `game` = 'manager'.
--   Pseudo   the admin renames a player (same rules as the sign-up: 2 to 24 characters, unique
--            whatever the case, no banned word); the player reads it once on the home page
--            (club_notices, kind 'pseudo_renamed'). Logged as `moderate_player`, action 'rename'.
-- Error codes: 42501 not an admin, P0002 unknown league, player or participant, 2BP01 the creator
-- is not removed, 22023 a name of the wrong length, FT010 banned league name, FT013 banned
-- pseudo, 23505 pseudo taken.

create function admin_list_manager_leagues()
returns table (league_id uuid, name text, is_public boolean, owner text, created_at timestamptz,
               member_count bigint, competitions text[], mercato_opened_at timestamptz,
               mercato_closed_at timestamptz, open_round int, round_ends_at timestamptz,
               season_ended_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin lists Manager leagues' using errcode = '42501';
  end if;
  return query
  select l.id, l.name, l.is_public, p.pseudo, l.created_at,
         (select count(*) from manager_members m where m.league_id = l.id),
         coalesce((select array_agg(c.name order by c.starts_on)
                   from competitions c where c.id = any (l.competition_ids)), '{}'),
         l.mercato_opened_at, l.mercato_closed_at, r.round, r.ends_at, h.ended_at
  from manager_leagues l
  left join profiles p on p.id = l.owner_id
  left join manager_honours h on h.league_id = l.id
  left join lateral private.manager_open_round(l.id) r on true
  order by l.created_at desc
  limit 5000;
end $$;
revoke execute on function admin_list_manager_leagues() from public, anon;
grant execute on function admin_list_manager_leagues() to authenticated;

-- The participants of a Manager league: the creator first (they may share its join time),
-- then the earliest to join.
create function admin_manager_league_members(p_league uuid)
returns table (user_id uuid, pseudo text, bib_number smallint, bib_color text, is_owner boolean,
               joined_at timestamptz, team_size bigint, budget_left int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the participants of a Manager league'
      using errcode = '42501';
  end if;
  return query
  select m.user_id, p.pseudo, p.bib_number, p.bib_color, l.owner_id = m.user_id, m.joined_at,
         (select count(*) from manager_awards a
          where a.league_id = m.league_id and a.user_id = m.user_id),
         (l.rules ->> 'budget')::numeric::int - private.manager_spent(m.league_id, m.user_id)
  from manager_members m
  join manager_leagues l on l.id = m.league_id
  join profiles p on p.id = m.user_id
  where m.league_id = p_league
  order by l.owner_id = m.user_id desc, m.joined_at, p.pseudo;
end $$;
revoke execute on function admin_manager_league_members(uuid) from public, anon;
grant execute on function admin_manager_league_members(uuid) to authenticated;

create function admin_rename_manager_league(p_league uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not is_admin() then
    raise exception 'only an admin renames a Manager league' using errcode = '42501';
  end if;
  select name into v_old from manager_leagues where id = p_league;
  if v_old is null then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  if char_length(v_name) not between 2 and 40 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  if is_banned_league_name(v_name) then
    raise exception 'banned name' using errcode = 'FT010';
  end if;
  update manager_leagues set name = v_name where id = p_league;
  perform private.log_admin_action('moderate_league', null,
    jsonb_build_object('game', 'manager', 'league', p_league,
                       'renamed_from', v_old, 'renamed_to', v_name));
end $$;
revoke execute on function admin_rename_manager_league(uuid, text) from public, anon;
grant execute on function admin_rename_manager_league(uuid, text) to authenticated;

-- The creator stays: the admin deletes the league instead. Their bids, athletes, lineups and
-- jokers go with the participant (foreign keys); a head-to-head already drawn against them is
-- played against an empty team.
create function admin_remove_manager_member(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_pseudo text;
begin
  if not is_admin() then
    raise exception 'only an admin removes a participant' using errcode = '42501';
  end if;
  select l.owner_id, p.pseudo into v_owner, v_pseudo
  from manager_members m
  join manager_leagues l on l.id = m.league_id
  join profiles p on p.id = m.user_id
  where m.league_id = p_league and m.user_id = p_user;
  if v_owner is null then
    raise exception 'unknown participant' using errcode = 'P0002';
  end if;
  if v_owner = p_user then
    raise exception 'the creator stays' using errcode = '2BP01';
  end if;
  delete from manager_members where league_id = p_league and user_id = p_user;
  perform private.log_admin_action('moderate_league', null,
    jsonb_build_object('game', 'manager', 'league', p_league, 'player', p_user,
                       'pseudo', v_pseudo, 'action', 'remove_member'));
end $$;
revoke execute on function admin_remove_manager_member(uuid, uuid) from public, anon;
grant execute on function admin_remove_manager_member(uuid, uuid) to authenticated;

create function admin_delete_manager_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if not is_admin() then
    raise exception 'only an admin deletes a Manager league' using errcode = '42501';
  end if;
  select name into v_name from manager_leagues where id = p_league;
  if v_name is null then
    raise exception 'unknown league' using errcode = 'P0002';
  end if;
  delete from manager_leagues where id = p_league;
  perform private.log_admin_action('moderate_league', null,
    jsonb_build_object('game', 'manager', 'league', p_league, 'deleted', v_name));
end $$;
revoke execute on function admin_delete_manager_league(uuid) from public, anon;
grant execute on function admin_delete_manager_league(uuid) to authenticated;

-- The player learns their new pseudo once, with the club notices of the home page.
alter table club_notices drop constraint club_notices_kind_check;
alter table club_notices add constraint club_notices_kind_check
  check (kind in ('validated', 'renamed', 'removed', 'merged', 'pseudo_renamed'));

-- Never an admin, as for blocking. The unique index and the banned-word trigger of profiles
-- refuse a pseudo taken (23505) or banned (FT013).
create function admin_rename_player(p_user uuid, p_pseudo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_old text;
  v_pseudo text := regexp_replace(trim(coalesce(p_pseudo, '')), ' {2,}', ' ', 'g');
begin
  if not is_admin() then
    raise exception 'only an admin renames a player' using errcode = '42501';
  end if;
  select pseudo into v_old from profiles where id = p_user and not is_admin;
  if v_old is null then
    raise exception 'unknown player' using errcode = 'P0002';
  end if;
  if char_length(v_pseudo) not between 2 and 24 then
    raise exception 'invalid pseudo' using errcode = '22023';
  end if;
  if v_pseudo = v_old then
    return;
  end if;
  update profiles set pseudo = v_pseudo where id = p_user;
  insert into club_notices (profile_id, kind, club_name, new_name)
  values (p_user, 'pseudo_renamed', v_old, v_pseudo);
  perform private.log_admin_action('moderate_player', null,
    jsonb_build_object('player', p_user, 'pseudo', v_old, 'action', 'rename',
                       'renamed_to', v_pseudo));
end $$;
revoke execute on function admin_rename_player(uuid, text) from public, anon;
grant execute on function admin_rename_player(uuid, text) to authenticated;
