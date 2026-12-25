-- #2506 (adversarial check of v0.68, #2347): admin_publish_national_team checks that the lock of
-- « Ma sélection » comes before the championship, but only on that day. Dates or an event brought
-- forward afterwards left the lock behind, frozen: the players picked their team during the events.
--
-- `lock_at` stays the one lock every function reads. `chosen_lock_at` keeps the one the admin set;
-- once published, `lock_at` is the earliest of it and of the start of the championship, until it
-- passes. Then it never moves again, as `pentathlons.locked_at`.

alter table national_team_games disable trigger national_team_frozen;
alter table national_team_games add column chosen_lock_at timestamptz;
update national_team_games set chosen_lock_at = lock_at;
alter table national_team_games alter column chosen_lock_at set not null;
alter table national_team_games enable trigger national_team_frozen;

-- A championship brought forward before the opening locks its game before it opens.
alter table national_team_games drop constraint national_team_games_dates;
alter table national_team_games add constraint national_team_games_dates
  check ((opens_on::timestamp at time zone 'Europe/Paris') < chosen_lock_at);

-- The first day of a competition (midnight, Paris time) or its first event, whichever comes first.
create function private.championship_start(p_competition uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select least(c.starts_on::timestamp at time zone 'Europe/Paris',
               (select min(e.starts_at) from events e where e.competition_id = c.id))
  from competitions c where c.id = p_competition
$$;
revoke execute on function private.championship_start(uuid) from public, anon, authenticated;

-- As in 20261225050000_national_team_games.sql, but a draft keeps the lock the admin sets, and a
-- published lock still ahead takes the one value that follows the championship.
create or replace function private.national_team_frozen() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and old.published_at is null) then
    new.chosen_lock_at := new.lock_at;
    return new;
  end if;
  if tg_op = 'DELETE'
     and (old.published_at is null
          or not exists (select 1 from competitions where id = old.competition_id)) then
    return old;
  end if;
  if tg_op = 'UPDATE' and old.lock_at > now()
     and (to_jsonb(new) - 'lock_at') = (to_jsonb(old) - 'lock_at')
     and new.lock_at = least(old.chosen_lock_at, private.championship_start(old.competition_id)) then
    return new;
  end if;
  raise exception 'a published national team game does not change' using errcode = 'FT113';
end $$;
revoke execute on function private.national_team_frozen() from public, anon, authenticated;
drop trigger national_team_frozen on national_team_games;
create trigger national_team_frozen before insert or update or delete on national_team_games
  for each row execute function private.national_team_frozen();

-- Moves the lock of a published game with its championship, while it is still ahead.
create function private.follow_championship(p_competition uuid) returns void
language sql security definer set search_path = public as $$
  update national_team_games g set lock_at = least(g.chosen_lock_at, s.start)
  from (select private.championship_start(p_competition) as start) s
  where g.competition_id = p_competition and g.published_at is not null and g.lock_at > now()
    and s.start is not null and g.lock_at <> least(g.chosen_lock_at, s.start)
$$;
revoke execute on function private.follow_championship(uuid) from public, anon, authenticated;

create function private.national_team_lock_follows() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.follow_championship(case
    when tg_table_name = 'competitions' then (to_jsonb(new) ->> 'id')::uuid
    when tg_op = 'DELETE' then (to_jsonb(old) ->> 'competition_id')::uuid
    else (to_jsonb(new) ->> 'competition_id')::uuid end);
  return null;
end $$;
revoke execute on function private.national_team_lock_follows() from public, anon, authenticated;
create trigger trg_national_team_lock_dates after update of starts_on on competitions
  for each row when (old.starts_on is distinct from new.starts_on)
  execute function private.national_team_lock_follows();
create trigger trg_national_team_lock_event_moved after update of starts_at on events
  for each row when (old.starts_at is distinct from new.starts_at)
  execute function private.national_team_lock_follows();
create trigger trg_national_team_lock_events after insert or delete on events
  for each row execute function private.national_team_lock_follows();

-- The games already published whose championship was brought forward.
select private.follow_championship(competition_id) from national_team_games;

-- As in 20261225050000_national_team_games.sql; the lock also comes before the first event.
create or replace function admin_publish_national_team(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
  v_game        national_team_games;
  v_women       int;
  v_men         int;
begin
  select * into v_game from national_team_games
  where competition_id = v_competition.id for update;
  if not found then
    raise exception 'no national team game to publish' using errcode = 'FT114';
  end if;
  if v_game.published_at is not null then
    raise exception 'a published national team game does not change' using errcode = 'FT113';
  end if;
  if v_game.lock_at <= now()
     or v_game.lock_at > private.championship_start(v_competition.id) then
    raise exception 'the lock must be ahead, before the championship' using errcode = 'FT115';
  end if;
  select women, men into v_women, v_men from private.french_athletes();
  if v_women + v_men < v_game.team_size then
    raise exception 'fewer French athletes than athletes to pick' using errcode = 'FT116';
  end if;
  if least(v_women, v_men) < v_game.min_per_gender then
    raise exception 'not enough French women or men' using errcode = 'FT117';
  end if;
  update national_team_games set published_at = now() where competition_id = v_competition.id;
end $$;
revoke execute on function admin_publish_national_team(text) from public, anon;
grant execute on function admin_publish_national_team(text) to authenticated;
