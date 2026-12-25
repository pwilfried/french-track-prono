-- #2551, found by the v0.69 break check (#1498): « Couper partout » gives back the cards on events
-- (matchdays) not locked yet, at the time of the stop only. A locked final put off and reopened later
-- kept the card of the stopped joker, which counted while nobody else could play it.
-- Now, whenever events change, the cards of the stopped jokers that are open again go back too. In the
-- Manager, a matchday locks with its first event, or on the first day of a competition without any: it
-- also opens again when that event is deleted, a first one is added or that day moves.
-- A joker simply turned off (set_joker_active) keeps its cards, as before.

-- Gives back the cards of a joker on what is not locked; how many.
create function private.give_back_joker_cards(p_game text, p_kind text) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_cards int;
begin
  if p_game = 'predictions' then
    delete from league_joker_plays p using private.open_joker_cards(p_game, p_kind) o
    where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = p_kind;
  else
    delete from manager_joker_plays p using private.open_joker_cards(p_game, p_kind) o
    where p.league_id = o.league_id and p.user_id = o.user_id and p.kind = p_kind;
  end if;
  get diagnostics v_cards = row_count;
  return v_cards;
end $$;
revoke execute on function private.give_back_joker_cards(text, text) from public, anon, authenticated;

-- As in 20261225162378_joker_emergency_stop.sql, through give_back_joker_cards().
create or replace function private.apply_joker_cuts(p_id uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v joker_cuts;
  v_cards int;
  v_announcement uuid;
  v_done bigint := 0;
begin
  for v in select * from joker_cuts
           where cancelled_at is null and done_at is null and cut_at <= now()
             and (p_id is null or id = p_id)
           order by id for update
  loop
    -- First the catalogue: no new card from here on, then the cards already down.
    update jokers set active = false where game = v.game and kind = v.kind;
    v_cards := private.give_back_joker_cards(v.game, v.kind);
    insert into announcements (kind, title, subtitle, link, notify)
    values ('joker', v.title, v.subtitle,
            case v.game when 'manager' then '/regles/manager' else '/regles' end, true)
    returning id into v_announcement;
    update joker_cuts set done_at = now(), cards = v_cards, announcement_id = v_announcement
    where id = v.id;
    -- In the name of the admin who asked: the cron job has no session.
    insert into admin_actions (admin_id, action, payload, before, after, reason)
    values (v.created_by, 'cut_joker',
            jsonb_build_object('game', v.game, 'kind', v.kind, 'cards', v_cards),
            jsonb_build_object(v.kind, true), jsonb_build_object(v.kind, false), v.reason);
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;
revoke execute on function private.apply_joker_cuts(uuid) from public, anon, authenticated;

-- By statement: with no joker stopped, the usual case, it reads one small table and stops there.
create function private.give_back_reopened_cards() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v joker_cuts;
  v_cards int;
begin
  for v in select * from joker_cuts where done_at is not null and restored_at is null
  loop
    v_cards := private.give_back_joker_cards(v.game, v.kind);
    if v_cards > 0 then
      update joker_cuts set cards = cards + v_cards where id = v.id;
    end if;
  end loop;
  return null;
end $$;
revoke execute on function private.give_back_reopened_cards() from public, anon, authenticated;
create trigger trg_give_back_reopened_cards after insert or update or delete on events
  for each statement execute function private.give_back_reopened_cards();
create trigger trg_give_back_reopened_cards after update of starts_on on competitions
  for each statement execute function private.give_back_reopened_cards();
