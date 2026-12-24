-- #2409 (v0.66.1), found by the v0.66 break check (#2298): the lock of a published Manager express
-- evening follows its events. It was written once, at publication (the start of the first event
-- then), and an event moved afterwards (admin_update_event, admin_shift_competition_events) left it
-- behind: moved earlier, into the past, players still changed their team after the start; the
-- competition shifted later, teams locked days too early.
--
-- Now, whenever an event of a published evening changes its start or its lock, the evening's lock
-- becomes the start of its first event; an event with a result counts with its own lock (a result
-- entered before the lock sets it to now, 20261122070000_result_locks_event.sql), so a result known
-- closes the evening. A withdrawal (DNS) enters no result: the evening stays open and the athlete
-- replaceable (#2040). A lock that has passed never moves later: once teams are locked, other
-- players have read them. Only the lock moves: credits, events and prices stay frozen (FT090).
-- save_express_team also refuses a team (FT095) once an event of the evening has started or has a
-- result, whatever the stored lock says.

-- The lock of an evening from its events: the first start, or the lock of an event with a result.
create function private.express_lock_from_events(p_evening uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select min(least(e.starts_at,
                   case when exists (select 1 from results r where r.event_id = e.id) then e.lock_at end))
  from express_events x join events e on e.id = x.event_id
  where x.evening_id = p_evening
$$;
revoke execute on function private.express_lock_from_events(uuid) from public, anon, authenticated;

-- Moves the lock of the published evenings of a moved event. Security definer: whoever moves the
-- event (an admin function), the evening follows. Its update runs one trigger level deeper, so the
-- freeze of published evenings lets it through (private.freeze_published_evening).
create function private.express_lock_follows_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update express_evenings v
  set lock_at = private.express_lock_from_events(v.id)
  where v.published_at is not null
    and v.lock_at > now()
    and v.id in (select x.evening_id from express_events x where x.event_id = new.id)
    and v.lock_at is distinct from private.express_lock_from_events(v.id);
  return null;
end $$;
revoke execute on function private.express_lock_follows_event() from public, anon, authenticated;
create trigger trg_express_lock_follows_event
  after update of starts_at, lock_at on events
  for each row
  when (old.starts_at is distinct from new.starts_at or old.lock_at is distinct from new.lock_at)
  execute function private.express_lock_follows_event();

-- The team, refused once the evening is locked by its stored lock or by its events (#2409).
create or replace function save_express_team(p_evening uuid, p_picks jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_evening express_evenings%rowtype;
  v_picks jsonb := coalesce(p_picks, '[]');
  v_spent int;
begin
  if v_user is null or private.is_blocked(v_user) then
    raise exception 'sign in to build a team' using errcode = '42501';
  end if;
  select * into v_evening from express_evenings where id = p_evening and published_at is not null;
  if not found then
    raise exception 'no such evening' using errcode = 'P0002';
  end if;
  if v_evening.lock_at <= now() or private.express_lock_from_events(p_evening) <= now() then
    raise exception 'the evening is locked' using errcode = 'FT095';
  end if;
  if jsonb_typeof(v_picks) <> 'array'
     or jsonb_array_length(v_picks) <> v_evening.event_count
     or (select count(distinct p ->> 'event_id') from jsonb_array_elements(v_picks) p)
        <> v_evening.event_count
     or exists (select 1 from jsonb_array_elements(v_picks) p
                where not exists (select 1 from express_events x
                                  where x.evening_id = p_evening
                                    and x.event_id::text = p ->> 'event_id')) then
    raise exception 'one athlete for each event' using errcode = 'FT096';
  end if;
  if exists (select 1 from jsonb_array_elements(v_picks) p
             where not exists (select 1 from express_prices x
                               where x.evening_id = p_evening
                                 and x.event_id::text = p ->> 'event_id'
                                 and x.athlete_id::text = p ->> 'athlete_id')) then
    raise exception 'an athlete not on the list' using errcode = 'FT097';
  end if;
  if exists (select 1 from jsonb_array_elements(v_picks) p
             join event_performances ep on ep.event_id::text = p ->> 'event_id'
                                       and ep.athlete_id::text = p ->> 'athlete_id'
             where ep.status = 'dns') then
    raise exception 'an athlete who withdrew' using errcode = 'FT098';
  end if;
  select sum(x.price) into v_spent
  from jsonb_array_elements(v_picks) p
  join express_prices x on x.evening_id = p_evening
                       and x.event_id::text = p ->> 'event_id'
                       and x.athlete_id::text = p ->> 'athlete_id';
  if v_spent > v_evening.budget then
    raise exception 'over the credits of the evening' using errcode = 'FT099';
  end if;
  -- The team row is locked by the upsert: two tabs of the same player wait for each other.
  insert into express_teams (evening_id, user_id, spent) values (p_evening, v_user, v_spent)
  on conflict (evening_id, user_id) do update set spent = excluded.spent, saved_at = now();
  delete from express_picks where evening_id = p_evening and user_id = v_user;
  insert into express_picks (evening_id, user_id, event_id, athlete_id)
  select p_evening, v_user, (p ->> 'event_id')::uuid, (p ->> 'athlete_id')::uuid
  from jsonb_array_elements(v_picks) p;
  return v_spent;
end $$;
revoke execute on function save_express_team(uuid, jsonb) from public, anon;
grant execute on function save_express_team(uuid, jsonb) to authenticated;
