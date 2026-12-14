-- #1637, after #1305: the functions a player calls with a competition slug run as their owner and
-- read every row. They now see a draft as unknown (P0002), like an unknown slug, so a guessed slug
-- reveals nothing and a draft never joins a league, an alert or the manager game. The admin
-- functions still reach drafts. A published competition behaves as before.
-- Error codes: 42501 not signed in or not the creator, P0002 unknown competition, FT009 finished
-- competition, FT030 no competition, FT010 banned name.

create or replace function create_league(p_name text, p_competition_slugs text[],
                                         p_public boolean default false,
                                         p_families text[] default '{}')
returns table (league_id uuid, invite_code text)
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid;
  v_code text;
  v_wanted int := coalesce((select count(distinct s) from unnest(p_competition_slugs) s), 0);
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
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
  return query select v_league, v_code;
end $$;

-- Adding a competition twice keeps its first date.
create or replace function add_league_competition(p_league uuid, p_competition_slug text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_ends date;
begin
  if auth.uid() is null
     or not exists (select 1 from leagues where id = p_league and owner_id = auth.uid()) then
    raise exception 'only the creator adds a competition' using errcode = '42501';
  end if;
  select id, ends_on into v_competition, v_ends from competitions
  where slug = p_competition_slug and not is_draft;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  if not private.is_open_to_leagues(v_ends) then
    raise exception 'competition finished' using errcode = 'FT009';
  end if;
  insert into league_competitions (league_id, competition_id, added_at)
  values (p_league, v_competition, now())
  on conflict do nothing;
end $$;

-- An unknown slug did nothing, silently; it now answers P0002 like a draft, so both look alike.
create or replace function turn_on_program_alert(p_competition text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_competition and not is_draft;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  insert into program_alerts (user_id, competition_id)
  values (auth.uid(), v_competition)
  on conflict do nothing;
end $$;

-- A draft an admin made eligible is not offered yet; private.manager_chosen_competitions reads
-- this list, so a manager league cannot be created on it either (FT027).
create or replace function list_manager_available_competitions()
returns table (competition_id uuid, name text, first_event_at timestamptz, city text, scope text,
               venue text, level text)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, private.manager_first_event(c.id), c.city, c.scope, c.venue, c.level
  from manager_competitions mc
  join competitions c on c.id = mc.competition_id
  where c.status <> 'finished' and not c.is_draft
  order by 3, c.name
$$;
