-- #2389 (v0.66): turning off a joker of the public set no longer blocks every new public league.
-- A public league is created with the cards of its fixed set (safety_net, spy, outsider,
-- cocorico) the admin left on: a card turned off is not replaced, and none at all gives a league
-- without jokers. A card turned back on is not added to the leagues created in the meantime.
-- A direct call still gets only that set: any other set, a card turned off included, is FT087.
-- Private leagues do not change: 5 distinct active jokers.

-- The cards of the public set the admin left on, in the order of the set.
create function private.active_public_league_jokers() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k order by i), '{}')
  from unnest(private.public_league_jokers()) with ordinality s(k, i)
  where exists (select 1 from jokers where game = 'predictions' and kind = s.k and active)
$$;
revoke execute on function private.active_public_league_jokers() from public, anon, authenticated;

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
    v_jokers := coalesce(p_jokers, private.classic_league_jokers());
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
revoke execute on function create_league(text, text[], boolean, text[], text[]) from public, anon;
grant execute on function create_league(text, text[], boolean, text[], text[]) to authenticated;
