-- #2043 (v0.65), « Quand un nouveau joker est activé » (decided by the owner on 23 Dec 2026):
-- - a joker the admin turns on (or a new kind added turned on) joins the cards to choose from,
--   marked « Nouveau »; it never joins a league by itself, the hand stays at 5 cards;
-- - the creator of a private league not started yet (no event locked) is told, and may swap a
--   card; once the league started, nothing moves.
-- jokers.activated_at: when the joker was last turned on (null for the jokers on since the start).
-- leagues.jokers_seen_at: when the creator last saved the league's cards (set_league_jokers, even
-- unchanged). league_new_jokers gives the creator the jokers turned on since the league was
-- created or since that save, that the league does not have; nothing for anyone else.

alter table jokers add column activated_at timestamptz;
alter table leagues add column jokers_seen_at timestamptz;

create function private.stamp_joker_activation() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    new.activated_at := now();
  end if;
  return new;
end $$;
revoke execute on function private.stamp_joker_activation() from public, anon, authenticated;
create trigger trg_stamp_joker_activation before insert or update of active on jokers
  for each row execute function private.stamp_joker_activation();

-- As in 20261223230000_league_joker_choice.sql, and the save is remembered (even unchanged): the
-- jokers turned on before it are no longer offered to the creator.
create or replace function set_league_jokers(p_league uuid, p_jokers text[]) returns void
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
  update leagues set jokers_seen_at = now() where id = p_league;
  select * into v_change from private.replace_league_jokers(p_league, p_jokers);
  if cardinality(v_change.added) = 0 and cardinality(v_change.removed) = 0 then
    return;
  end if;
  insert into league_moments (league_id, key, kind, user_id, data)
  values (p_league, 'jokers_changed:' || gen_random_uuid(), 'jokers_changed', auth.uid(),
          jsonb_build_object('jokers_added', to_jsonb(v_change.added),
                             'jokers_removed', to_jsonb(v_change.removed)));
end $$;

-- The jokers turned on since the creator last looked, offered to swap a card: only the creator of
-- a private league not started yet sees them; anyone else, an empty list. In catalogue order.
create function league_new_jokers(p_league uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_league leagues%rowtype;
begin
  if auth.uid() is null or not is_league_member(p_league) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  select * into v_league from leagues where id = p_league;
  if v_league.owner_id is distinct from auth.uid() or v_league.is_public
     or private.league_jokers_frozen(p_league) then
    return '{}';
  end if;
  return coalesce((select array_agg(j.kind order by j.position) from jokers j
                   where j.game = 'predictions' and j.active
                     and j.activated_at > coalesce(v_league.jokers_seen_at, v_league.created_at)
                     and not exists (select 1 from league_jokers lj
                                     where lj.league_id = p_league and lj.kind = j.kind)), '{}');
end $$;
revoke execute on function league_new_jokers(uuid) from public, anon;
grant execute on function league_new_jokers(uuid) to authenticated;
