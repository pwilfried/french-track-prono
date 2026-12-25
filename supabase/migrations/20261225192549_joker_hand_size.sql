-- #2549 (v0.69.1): with fewer than 5 active jokers, nobody could create a private league nor change
-- its cards. The hand of a private league is now 5 distinct active jokers, or every active one when
-- the admin left fewer on (none at all: a league without cards), in the predictions and in the
-- Manager. Same rule as jokerHandSize (src/domain/league-joker-choice.ts). Public leagues do not
-- change. Error code: FT087 not a valid set of jokers.

-- FT087 unless p_jokers is a full hand of the game: distinct active jokers, 5 or all that are left.
create function private.check_joker_hand(p_game text, p_jokers text[]) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  v_size int := least(5, (select count(*) from jokers where game = p_game and active));
begin
  if p_jokers is null
     or cardinality(p_jokers) <> v_size
     or (select count(distinct k) from unnest(p_jokers) k) <> v_size
     or (select count(*) from jokers
         where game = p_game and active and kind = any(p_jokers)) <> v_size then
    raise exception 'a private league has % distinct active jokers', v_size using errcode = 'FT087';
  end if;
end $$;
revoke execute on function private.check_joker_hand(text, text[]) from public, anon, authenticated;

create or replace function private.check_league_jokers(p_jokers text[]) returns void
language sql stable security definer set search_path = public as $$
  select private.check_joker_hand('predictions', p_jokers)
$$;
create or replace function private.check_manager_league_jokers(p_jokers text[]) returns void
language sql stable security definer set search_path = public as $$
  select private.check_joker_hand('manager', p_jokers)
$$;

-- The hand of a private league whose creator chose nothing: the proposed set, or every active
-- joker when no more than 5 are left (the only hand possible).
create function private.default_joker_hand(p_game text, p_proposed text[]) returns text[]
language sql stable security definer set search_path = public as $$
  select case when count(*) <= 5 then coalesce(array_agg(kind order by position), '{}')
              else p_proposed end
  from jokers where game = p_game and active
$$;
revoke execute on function private.default_joker_hand(text, text[])
  from public, anon, authenticated;

-- As in 20261224090000_public_league_active_jokers.sql, with the hand by default above.
create or replace function create_league(p_name text, p_competition_slugs text[],
                                         p_public boolean default false,
                                         p_families text[] default '{}',
                                         p_jokers text[] default null)
returns table (league_id uuid, invite_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid;
  v_code text;
  v_wanted int := coalesce((select count(distinct s) from unnest(p_competition_slugs) s), 0);
  v_jokers text[];
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if p_public then
    v_jokers := private.active_public_league_jokers();
    if p_jokers is not null
       and (select array_agg(distinct k order by k) from unnest(p_jokers) k)
           is distinct from (select array_agg(k order by k) from unnest(v_jokers) k) then
      raise exception 'a public league has the active cards of its fixed set'
        using errcode = 'FT087';
    end if;
  else
    v_jokers := coalesce(p_jokers, private.default_joker_hand('predictions',
                                                              private.classic_league_jokers()));
    perform private.check_league_jokers(v_jokers);
  end if;
  if p_public and is_banned_league_name(p_name) then
    raise exception 'banned name' using errcode = 'FT010';
  end if;
  if v_wanted = 0 then
    raise exception 'a league needs a competition' using errcode = 'FT030';
  end if;
  if (select count(*) from competitions
      where slug = any(p_competition_slugs) and not is_draft) <> v_wanted then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  if exists (select 1 from competitions
             where slug = any(p_competition_slugs) and not private.is_open_to_leagues(ends_on)) then
    raise exception 'competition finished' using errcode = 'FT009';
  end if;
  insert into leagues (name, owner_id, is_public) values (trim(p_name), auth.uid(), p_public)
  returning id, leagues.invite_code into v_league, v_code;
  insert into league_members (league_id, user_id, role) values (v_league, auth.uid(), 'owner');
  insert into league_competitions (league_id, competition_id, added_at)
  select v_league, c.id, now() from competitions c where c.slug = any(p_competition_slugs);
  insert into league_families (league_id, family)
  select distinct v_league, f from unnest(coalesce(p_families, '{}')) f;
  -- The trigger gave every active joker: the league keeps the ones chosen.
  perform private.replace_league_jokers(v_league, v_jokers);
  return query select v_league, v_code;
end $$;

-- As in 20261224100000_manager_league_joker_choice.sql, with the hand by default above.
create or replace function create_manager_league(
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
    v_jokers := coalesce(p_jokers, private.default_joker_hand('manager',
                                                              private.proposed_manager_jokers()));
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
