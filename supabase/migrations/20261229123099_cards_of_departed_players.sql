-- #3099: a card that touches another player (« Sabotage » in the prediction leagues, « Faux départ »
-- in the Manager) no longer counts once its author is gone before the lock. Decision of the owner,
-- 29 Dec 2026:
-- - gone: left the league, removed from it, suspended for good, or account deleted (the card already
--   went with the account);
-- - the card is taken off the event, as if never played: the target loses nothing and reads nothing,
--   the next sabotage on them counts, no notification at the lock. It is back in the hand: a member
--   who comes back may play it again, it never goes down again by itself;
-- - gone after the lock: nothing changes. A final put off and open again is locked again later: the
--   authors gone meanwhile are gone before that lock;
-- - a suspension for good undone does not put the card down again either.
-- Errors: 42501 a card played while its author leaves.

-- Takes off the cards aimed at another member, on events not locked yet, whose author is gone, or
-- was since they played it. Null: every league, player or event.
create function private.void_departed_cards(p_league uuid, p_user uuid, p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from league_joker_plays p using events e
  where e.id = p.event_id and e.lock_at > now() and p.target_id is not null
    and (p_league is null or p.league_id = p_league)
    and (p_user is null or p.user_id = p_user)
    and (p_event is null or p.event_id = p_event)
    and (private.is_blocked(p.user_id)
         or exists (select 1 from league_memberships m
                    where m.league_id = p.league_id and m.user_id = p.user_id
                      and m.left_at is not null)
         or exists (select 1 from league_member_absences a
                    where a.league_id = p.league_id and a.user_id = p.user_id
                      and a.left_at >= p.played_at));
end $$;
revoke execute on function private.void_departed_cards(uuid, uuid, uuid)
  from public, anon, authenticated;

-- A member leaves or is removed. A card being played ends first (the lock of play_league_joker);
-- the next one is refused below.
create function private.void_cards_on_departure() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(
    hashtextextended('joker_hand:' || new.league_id || ':' || new.user_id, 0));
  perform private.void_departed_cards(new.league_id, new.user_id, null);
  return null;
end $$;
revoke execute on function private.void_cards_on_departure() from public, anon, authenticated;
create trigger trg_void_cards_on_departure after update of left_at on league_memberships
  for each row when (old.left_at is null and new.left_at is not null)
  execute function private.void_cards_on_departure();

-- play_league_joker reads the membership before it waits for that lock: read again here.
create function private.refuse_departed_card() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from league_members
                 where league_id = new.league_id and user_id = new.user_id) then
    raise exception 'not a member of this league' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function private.refuse_departed_card() from public, anon, authenticated;
create trigger trg_refuse_departed_card before insert on league_joker_plays
  for each row when (new.target_id is not null)
  execute function private.refuse_departed_card();

-- A player suspended for good is gone from every league. Their head-to-heads of the Manager are
-- still played, without the card aimed at the opponent.
create function private.void_cards_on_suspension() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('joker_hand:' || m.league_id || ':' || new.id, 0))
  from (select league_id from league_members where user_id = new.id order by league_id) m;
  perform private.void_departed_cards(null, new.id, null);
  delete from manager_joker_plays p using private.open_joker_cards('manager', 'false_start') o
  where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = 'false_start'
    and p.user_id = new.id;
  return null;
end $$;
revoke execute on function private.void_cards_on_suspension() from public, anon, authenticated;
create trigger trg_void_cards_on_suspension after update of blocked_at on profiles
  for each row when (old.blocked_at is null and new.blocked_at is not null)
  execute function private.void_cards_on_suspension();

-- A final put off after its lock is open again.
create function private.void_cards_on_reopening() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.void_departed_cards(null, null, new.id);
  return null;
end $$;
revoke execute on function private.void_cards_on_reopening() from public, anon, authenticated;
create trigger trg_void_cards_on_reopening after update of lock_at on events
  for each row when (new.lock_at > old.lock_at)
  execute function private.void_cards_on_reopening();

-- The cards already down on events not locked yet. A result already told does not move.
select private.void_departed_cards(null, null, null);
delete from manager_joker_plays p using private.open_joker_cards('manager', 'false_start') o
where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = 'false_start'
  and private.is_blocked(p.user_id);
