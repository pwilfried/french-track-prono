-- #2212 (v0.66): the creator of a private Manager league picks its 5 jokers, a public Manager league
-- gets a fixed simple set (mock-up boards/2043/choix, screens 8 to 12, validated by the owner on
-- 23 Dec 2026). Same rules as src/domain/manager-joker-choice.ts:
-- - a private league has exactly 5 jokers, distinct, of the Manager catalogue, turned on by the
--   admin. Without a choice, the proposed selection: captain, extended_bench, coaching,
--   home_advantage, express_transfer;
-- - a public league has the cards of its fixed set the admin left on: home_advantage,
--   personal_best, false_start, scout (a card turned off is not replaced, as #2389). A direct call
--   gets only that set: any other set is FT087;
-- - the creator changes the cards until the mercato opens; afterwards the choice is frozen;
-- - a joker the admin turned off is refused when a league is created, changed or a card is played
--   (a matchday card or « Transfert express »), even on a direct call; the hand no longer shows it;
-- - a joker the admin turns on never joins a league by itself: the creator of a league whose
--   mercato is not open is told (manager_league_new_jokers) and may swap a card;
-- - the leagues already created keep their eight jokers.
-- The trigger that gives every active joker to each new league stays only for the rows written
-- directly by the server (tests, demo data): players create leagues through create_manager_league.
-- Error codes: 42501 not signed in / not the creator, FT087 not a valid set of jokers, FT088 the
-- jokers of the league can no longer change (mercato open, or a public league), FT045 a joker
-- turned off is played.

-- ---------------------------------------------------------------------------------------------
-- The sets.

create function private.proposed_manager_jokers() returns text[]
language sql immutable set search_path = public as $$
  select array['captain', 'extended_bench', 'coaching', 'home_advantage', 'express_transfer']
$$;
create function private.public_manager_jokers() returns text[]
language sql immutable set search_path = public as $$
  select array['home_advantage', 'personal_best', 'false_start', 'scout']
$$;
revoke execute on function private.proposed_manager_jokers() from public, anon, authenticated;
revoke execute on function private.public_manager_jokers() from public, anon, authenticated;

-- The cards of the public set the admin left on, in the order of the set.
create function private.active_public_manager_jokers() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k order by i), '{}')
  from unnest(private.public_manager_jokers()) with ordinality s(k, i)
  where exists (select 1 from jokers where game = 'manager' and kind = s.k and active)
$$;
revoke execute on function private.active_public_manager_jokers() from public, anon, authenticated;

-- FT087 unless p_jokers is 5 distinct jokers of the Manager catalogue, all turned on.
create function private.check_manager_league_jokers(p_jokers text[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(cardinality(p_jokers), 0) <> 5
     or (select count(distinct k) from unnest(p_jokers) k) <> 5
     or (select count(*) from jokers
         where game = 'manager' and active and kind = any(p_jokers)) <> 5 then
    raise exception 'a Manager league has 5 distinct active jokers' using errcode = 'FT087';
  end if;
end $$;
revoke execute on function private.check_manager_league_jokers(text[])
  from public, anon, authenticated;

-- Replaces the jokers of a Manager league (nothing played yet: the mercato is not open).
create function private.replace_manager_league_jokers(p_league uuid, p_jokers text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from manager_league_jokers where league_id = p_league and kind <> all(p_jokers);
  insert into manager_league_jokers (league_id, kind)
  select p_league, k from unnest(p_jokers) k
  on conflict do nothing;
end $$;
revoke execute on function private.replace_manager_league_jokers(uuid, text[])
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Creating a league: its jokers. As in 20261223090000_manager_player_count.sql, with p_jokers.

alter table manager_leagues add column jokers_seen_at timestamptz;

drop function create_manager_league(text, boolean, uuid[], int);
create function create_manager_league(
  p_name text, p_public boolean, p_competitions uuid[], p_players int default 4,
  p_jokers text[] default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_competitions uuid[];
  v_league uuid;
  v_jokers text[];
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if coalesce(p_public, false) then
    v_jokers := private.active_public_manager_jokers();
    if p_jokers is not null
       and (select array_agg(distinct k order by k) from unnest(p_jokers) k)
           is distinct from (select array_agg(k order by k) from unnest(v_jokers) k) then
      raise exception 'a public Manager league has the active cards of its fixed set'
        using errcode = 'FT087';
    end if;
  else
    v_jokers := coalesce(p_jokers, private.proposed_manager_jokers());
    perform private.check_manager_league_jokers(v_jokers);
  end if;
  if is_banned_league_name(v_name) then
    raise exception 'banned name' using errcode = 'FT010';
  end if;
  perform private.check_manager_players(p_players);
  v_competitions := private.manager_chosen_competitions(p_competitions, p_players);
  insert into manager_leagues (name, is_public, owner_id, rules, competition_ids, player_target)
  values (v_name, coalesce(p_public, false), auth.uid(), (select rules from manager_rules),
          v_competitions, p_players)
  returning id into v_league;
  insert into manager_members (league_id, user_id) values (v_league, auth.uid());
  -- The trigger gave every active joker: the league keeps the ones chosen.
  perform private.replace_manager_league_jokers(v_league, v_jokers);
  return v_league;
end $$;
revoke execute on function create_manager_league(text, boolean, uuid[], int, text[])
  from public, anon;
grant execute on function create_manager_league(text, boolean, uuid[], int, text[])
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Changing the jokers of a private league, by its creator, while the mercato is not open. The
-- save is remembered (even unchanged): the jokers turned on before it are no longer offered.

create function set_manager_league_jokers(p_league uuid, p_jokers text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or not exists (select 1 from manager_leagues where id = p_league and owner_id = auth.uid()) then
    raise exception 'only the creator changes the jokers' using errcode = '42501';
  end if;
  if (select is_public from manager_leagues where id = p_league) then
    raise exception 'a public Manager league has its fixed jokers' using errcode = 'FT088';
  end if;
  perform private.check_manager_league_jokers(p_jokers);
  -- One change at a time, and never while the mercato opens: launch_manager_mercato updates the
  -- same row.
  perform 1 from manager_leagues where id = p_league for update;
  if (select mercato_opened_at from manager_leagues where id = p_league) is not null then
    raise exception 'the mercato is open' using errcode = 'FT088';
  end if;
  update manager_leagues set jokers_seen_at = now() where id = p_league;
  perform private.replace_manager_league_jokers(p_league, p_jokers);
end $$;
revoke execute on function set_manager_league_jokers(uuid, text[]) from public, anon;
grant execute on function set_manager_league_jokers(uuid, text[]) to authenticated;

-- The jokers turned on since the creator last looked, offered to swap a card: only the creator of
-- a private league whose mercato is not open sees them; anyone else, an empty list. In catalogue
-- order.
create function manager_league_new_jokers(p_league uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_league manager_leagues%rowtype;
begin
  if auth.uid() is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  select * into v_league from manager_leagues where id = p_league;
  if v_league.owner_id is distinct from auth.uid() or v_league.is_public
     or v_league.mercato_opened_at is not null then
    return '{}';
  end if;
  return coalesce((select array_agg(j.kind order by j.position) from jokers j
                   where j.game = 'manager' and j.active
                     and j.activated_at > coalesce(v_league.jokers_seen_at, v_league.created_at)
                     and not exists (select 1 from manager_league_jokers mj
                                     where mj.league_id = p_league and mj.kind = j.kind)), '{}');
end $$;
revoke execute on function manager_league_new_jokers(uuid) from public, anon;
grant execute on function manager_league_new_jokers(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A joker the admin turned off is never played, even in a league that has it: the players no
-- longer read it in their hand (the functions that need every row are security definer), and the
-- database refuses it when played.

drop policy members_read on manager_league_jokers;
create policy members_read on manager_league_jokers for select to authenticated
  using ((select is_admin())
         or (is_manager_member(league_id)
             and exists (select 1 from jokers j
                         where j.game = 'manager' and j.kind = manager_league_jokers.kind
                           and j.active)));

create function private.refuse_inactive_manager_joker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jokers where game = 'manager' and kind = new.kind and active) then
    raise exception 'this joker is turned off' using errcode = 'FT045';
  end if;
  return new;
end $$;
revoke execute on function private.refuse_inactive_manager_joker() from public, anon, authenticated;
create trigger trg_refuse_inactive_manager_joker before insert or update of kind
  on manager_joker_plays
  for each row execute function private.refuse_inactive_manager_joker();
create trigger trg_refuse_inactive_manager_joker before insert on manager_express_transfers
  for each row execute function private.refuse_inactive_manager_joker();

-- ---------------------------------------------------------------------------------------------
-- Before joining: as in 20261223090000_manager_player_count.sql, with the jokers of the league
-- (catalogue order). Never its name nor its players.

drop function manager_invite_status(text);
create function manager_invite_status(p_code text)
returns table (status text, player_target int, competition_count int, season_legs int,
               jokers text[])
language plpgsql security definer set search_path = public as $$
declare v_league manager_leagues;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select * into v_league from manager_leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league.id is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return;
  end if;
  status := case
    when is_manager_member(v_league.id) then 'open'
    when v_league.mercato_opened_at is not null then 'mercato_open'
    when (select count(*) from manager_members where league_id = v_league.id)
         >= v_league.player_target then 'full'
    else 'open' end;
  player_target := v_league.player_target;
  competition_count := private.manager_counted_competitions(v_league.id,
    greatest(coalesce(v_league.mercato_starts_at, now()), now()));
  season_legs := private.manager_planned_legs(v_league.id);
  jokers := coalesce((select array_agg(mj.kind order by j.position)
                      from manager_league_jokers mj
                      join jokers j on j.game = 'manager' and j.kind = mj.kind
                      where mj.league_id = v_league.id), '{}');
  return next;
end $$;
revoke execute on function manager_invite_status(text) from public, anon;
grant execute on function manager_invite_status(text) to authenticated;
