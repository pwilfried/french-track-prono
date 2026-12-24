-- #2043 (v0.65): the creator of a private league picks its 5 jokers (mock-up « Choisir les jokers
-- de sa ligue » validated by the owner on 23 Dec 2026). Same rules as
-- src/domain/league-joker-choice.ts:
-- - a private league has exactly 5 jokers, distinct, of the predictions catalogue, turned on by
--   the admin. Without a choice, the « Classique » set: double, all_or_nothing, safety_net, spy,
--   outsider;
-- - a public league always has the 4 fixed jokers safety_net, spy, outsider, cocorico (never a
--   sabotage between strangers);
-- - the creator changes the cards until the first locked event of the league (an event of its
--   competitions locked after the competition entered it); afterwards the choice is frozen. A
--   card taken out leaves the podiums it was put on, in the same transaction (the foreign key of
--   league_joker_plays cascades), and the feed tells the members (moment « jokers_changed »);
-- - a joker the admin turned off is refused when a league is created, changed or a card is put
--   down, even on a direct call;
-- - the leagues already created keep their jokers.
-- The trigger that gave every active joker to each new league stays only for the rows written
-- directly by the server (tests, demo data): players create leagues through create_league only.
-- Before joining, league_invite_jokers shows the jokers of a code, never the league's name nor its
-- players, and counts a wrong code like league_invite_status (10 an hour, FT012).
-- Error codes: 42501 not signed in / not the creator, FT087 not a valid set of jokers, FT088 the
-- jokers of the league can no longer change (first event locked, or a public league).

-- ---------------------------------------------------------------------------------------------
-- The sets.

create function private.classic_league_jokers() returns text[]
language sql immutable set search_path = public as $$
  select array['double', 'all_or_nothing', 'safety_net', 'spy', 'outsider']
$$;
create function private.public_league_jokers() returns text[]
language sql immutable set search_path = public as $$
  select array['safety_net', 'spy', 'outsider', 'cocorico']
$$;
revoke execute on function private.classic_league_jokers() from public, anon, authenticated;
revoke execute on function private.public_league_jokers() from public, anon, authenticated;

-- FT087 unless p_jokers is 5 distinct jokers of the predictions catalogue, all turned on.
create function private.check_league_jokers(p_jokers text[]) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(cardinality(p_jokers), 0) <> 5
     or (select count(distinct k) from unnest(p_jokers) k) <> 5
     or (select count(*) from jokers
         where game = 'predictions' and active and kind = any(p_jokers)) <> 5 then
    raise exception 'a league has 5 distinct active jokers' using errcode = 'FT087';
  end if;
end $$;
revoke execute on function private.check_league_jokers(text[]) from public, anon, authenticated;

-- True once an event the league counts is locked: its jokers no longer change.
create function private.league_jokers_frozen(p_league uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from league_competitions lc
                 join events e on e.competition_id = lc.competition_id
                 where lc.league_id = p_league and e.lock_at <= now()
                   and (lc.added_at is null or e.lock_at >= lc.added_at))
$$;
revoke execute on function private.league_jokers_frozen(uuid) from public, anon, authenticated;

-- Replaces the jokers of a league; the cards taken out leave the podiums (foreign key cascade).
-- Returns the jokers added and taken out, for the feed.
create function private.replace_league_jokers(p_league uuid, p_jokers text[],
                                              out added text[], out removed text[])
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(array_agg(k order by k), '{}') into added
  from unnest(p_jokers) k
  where not exists (select 1 from league_jokers where league_id = p_league and kind = k);
  select coalesce(array_agg(kind order by kind), '{}') into removed
  from league_jokers where league_id = p_league and kind <> all(p_jokers);
  delete from league_jokers where league_id = p_league and kind <> all(p_jokers);
  insert into league_jokers (league_id, kind)
  select p_league, k from unnest(p_jokers) k
  on conflict do nothing;
end $$;
revoke execute on function private.replace_league_jokers(uuid, text[])
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Creating a league: its jokers. Without p_jokers, « Classique » (or the fixed set of a public
-- league). A public league accepts only its fixed set.

drop function create_league(text, text[], boolean, text[]);
create function create_league(p_name text, p_competition_slugs text[],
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
    v_jokers := private.public_league_jokers();
    if p_jokers is not null
       and (select array_agg(distinct k order by k) from unnest(p_jokers) k)
           is distinct from (select array_agg(k order by k) from unnest(v_jokers) k) then
      raise exception 'a public league has its fixed jokers' using errcode = 'FT087';
    end if;
    if (select count(*) from jokers
        where game = 'predictions' and active and kind = any(v_jokers)) <> cardinality(v_jokers) then
      raise exception 'a joker of the public set is turned off' using errcode = 'FT087';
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

-- ---------------------------------------------------------------------------------------------
-- Changing the jokers of a private league, by its creator, before its first locked event.

alter table league_moments drop constraint league_moments_kind_check;
alter table league_moments add constraint league_moments_kind_check
  check (kind in ('perfect_podium', 'new_leader', 'duel_result', 'mercato_win', 'badge', 'streak',
                  'trophy', 'member_left', 'sabotage', 'mirror', 'sabotage_missed',
                  'jokers_changed'));

create function set_league_jokers(p_league uuid, p_jokers text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_change record;
begin
  if auth.uid() is null
     or not exists (select 1 from leagues where id = p_league and owner_id = auth.uid()) then
    raise exception 'only the creator changes the jokers' using errcode = '42501';
  end if;
  if (select is_public from leagues where id = p_league) then
    raise exception 'a public league has its fixed jokers' using errcode = 'FT088';
  end if;
  perform private.check_league_jokers(p_jokers);
  -- One change at a time: two tabs of the creator cannot both pass the checks below.
  perform 1 from leagues where id = p_league for update;
  if private.league_jokers_frozen(p_league) then
    raise exception 'the first event of the league is locked' using errcode = 'FT088';
  end if;
  select * into v_change from private.replace_league_jokers(p_league, p_jokers);
  if cardinality(v_change.added) = 0 and cardinality(v_change.removed) = 0 then
    return;
  end if;
  insert into league_moments (league_id, key, kind, user_id, data)
  values (p_league, 'jokers_changed:' || gen_random_uuid(), 'jokers_changed', auth.uid(),
          jsonb_build_object('jokers_added', to_jsonb(v_change.added),
                             'jokers_removed', to_jsonb(v_change.removed)));
end $$;
revoke execute on function set_league_jokers(uuid, text[]) from public, anon;
grant execute on function set_league_jokers(uuid, text[]) to authenticated;

-- Whether the jokers of a league can still change: a member asks (the creator sees the button).
create function league_jokers_editable(p_league uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  return not (select is_public from leagues where id = p_league)
         and not private.league_jokers_frozen(p_league);
end $$;
revoke execute on function league_jokers_editable(uuid) from public, anon;
grant execute on function league_jokers_editable(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A joker the admin turned off is never put down, even in a league that has it.

create function private.refuse_inactive_joker() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jokers where game = 'predictions' and kind = new.kind and active) then
    raise exception 'this joker is turned off' using errcode = 'FT045';
  end if;
  return new;
end $$;
create trigger trg_refuse_inactive_joker before insert on league_joker_plays
  for each row execute function private.refuse_inactive_joker();

-- ---------------------------------------------------------------------------------------------
-- Before joining: the jokers of the league behind a code, nothing else. Null for an unknown code,
-- remembered as a wrong one (league_invite_status and join_league count the same failures).

create function league_invite_jokers(p_code text) returns text[]
language plpgsql security definer set search_path = public as $$
declare v_league uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if (select count(*) from league_join_failures
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
    raise exception 'too many wrong codes, try again later' using errcode = 'FT012';
  end if;
  select id into v_league from leagues
  where invite_code = upper(regexp_replace(p_code, '\s', '', 'g'));
  if v_league is null then
    insert into league_join_failures (user_id) values (auth.uid());
    return null;
  end if;
  return coalesce((select array_agg(lj.kind order by j.position)
                   from league_jokers lj
                   join jokers j on j.game = 'predictions' and j.kind = lj.kind
                   where lj.league_id = v_league), '{}');
end $$;
revoke execute on function league_invite_jokers(text) from public, anon;
grant execute on function league_invite_jokers(text) to authenticated;
