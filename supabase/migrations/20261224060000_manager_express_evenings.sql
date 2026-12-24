-- #2039 (v0.66), Manager express: the admin prepares an evening. From an existing competition, the
-- admin picks the events of the evening (one athlete per event in a team), keeps 5 or 6 of each
-- event's entrants and prices each one by hand, in whole credits. The credits a player spends and
-- the number of events are the evening's own settings (30 credits and 3 events when it is created,
-- 3 to 5 events), chosen in the back-office, never written in the code (boards/2039/README.md).
-- With 3 events: a sprint, a distance race and a field event; with more, the admin picks freely.
-- Publishing checks the evening, sets its lock (the start of its first event) and freezes it: the
-- settings, the events and the prices no longer change. Results are those of the events: nothing
-- is entered twice. The season Manager leagues are untouched.
--
-- Tables, read by everyone once published, by the admins only before; written by nobody through
-- the API, only by the admin_ functions below (and the cascades of a deleted competition, event
-- or entry).
-- Error codes: 42501 not an admin; FT090 the evening is published (nothing changes any more);
-- FT091 the events are not right (not of the competition, more than the evening's number, missing,
-- or not a sprint, a distance race and a field event with 3); FT092 an event has fewer than 5 or
-- more than 6 priced athletes, or one not entered; FT093 the prices leave no real choice (fewer
-- than 2 teams within the credits, or none above them); FT094 the first event has started.

create table express_evenings (
  id             uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  -- The credits of every player for this evening.
  budget         int not null default 30 check (budget between 5 and 100),
  -- How many events, so how many athletes in a team.
  event_count    int not null default 3 check (event_count between 3 and 5),
  -- Set at publication: the start of the first event, the same lock for every team.
  lock_at        timestamptz,
  published_at   timestamptz,
  created_at     timestamptz not null default now(),
  check ((lock_at is null) = (published_at is null))
);
create index on express_evenings (competition_id);

create table express_events (
  evening_id uuid not null references express_evenings(id) on delete cascade,
  event_id   uuid not null references events(id) on delete cascade,
  position   int not null check (position between 1 and 5),
  primary key (evening_id, event_id),
  unique (evening_id, position)
);
create index on express_events (event_id);

create table express_prices (
  evening_id uuid not null,
  event_id   uuid not null,
  athlete_id uuid not null,
  price      int not null check (price between 1 and 100),
  primary key (evening_id, event_id, athlete_id),
  foreign key (evening_id, event_id) references express_events(evening_id, event_id)
    on delete cascade,
  foreign key (event_id, athlete_id) references entries(event_id, athlete_id) on delete cascade
);
create index on express_prices (event_id, athlete_id);

alter table express_evenings enable row level security;
alter table express_events enable row level security;
alter table express_prices enable row level security;
-- Visitors cannot call is_admin(): they have their own policies. A stored policy calls
-- private.express_published by its oid, without the usage right on the schema (as is_blocked).
create policy read_published on express_evenings for select to anon
  using (published_at is not null);
create policy read_published_or_admin on express_evenings for select to authenticated
  using (published_at is not null or (select is_admin()));
create function private.express_published(p_evening uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from express_evenings where id = p_evening and published_at is not null)
$$;
revoke execute on function private.express_published(uuid) from public;
grant execute on function private.express_published(uuid) to anon, authenticated;
create policy read_published on express_events for select to anon
  using (private.express_published(evening_id));
create policy read_published_or_admin on express_events for select to authenticated
  using (private.express_published(evening_id) or (select is_admin()));
create policy read_published on express_prices for select to anon
  using (private.express_published(evening_id));
create policy read_published_or_admin on express_prices for select to authenticated
  using (private.express_published(evening_id) or (select is_admin()));
revoke insert, update, delete, truncate on express_evenings, express_events, express_prices
  from anon, authenticated;

-- A published evening is frozen, whoever writes (a later function, the service key): a direct
-- statement on it is refused. The cascades of a deleted competition, event or entry still go
-- through (they run from a foreign key trigger, one level deeper).
create function private.freeze_express_evening() returns trigger
language plpgsql set search_path = public as $$
declare
  v_evening uuid := case when tg_op = 'INSERT' then new.evening_id else old.evening_id end;
begin
  if pg_trigger_depth() = 1
     and exists (select 1 from express_evenings where id = v_evening and published_at is not null) then
    raise exception 'the evening is published' using errcode = 'FT090';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function private.freeze_express_evening() from public, anon, authenticated;
create trigger trg_freeze_express_events before insert or update or delete on express_events
  for each row execute function private.freeze_express_evening();
create trigger trg_freeze_express_prices before insert or update or delete on express_prices
  for each row execute function private.freeze_express_evening();

create function private.freeze_published_evening() returns trigger
language plpgsql set search_path = public as $$
begin
  if pg_trigger_depth() = 1 and old.published_at is not null then
    raise exception 'the evening is published' using errcode = 'FT090';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke execute on function private.freeze_published_evening() from public, anon, authenticated;
create trigger trg_freeze_published_evening before update or delete on express_evenings
  for each row execute function private.freeze_published_evening();

-- A new evening on a competition (by its slug), with the default settings of the table.
create function admin_create_express_evening(p_competition text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  insert into express_evenings (competition_id)
  select id from competitions where slug = p_competition
  returning id into v_id;
  if v_id is null then
    raise exception 'no such competition' using errcode = 'P0002';
  end if;
  return v_id;
end $$;
revoke execute on function admin_create_express_evening(text) from public, anon;
grant execute on function admin_create_express_evening(text) to authenticated;

-- Saves the whole draft at once: its settings, then its events in order, each with its priced
-- athletes ([{event_id, prices: [{athlete_id, price}]}]). The events and prices saved before are
-- replaced. A draft may be incomplete; publishing checks the rest.
create function admin_save_express_evening(
  p_evening uuid, p_budget int, p_event_count int, p_events jsonb
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_evening express_evenings%rowtype;
  v_event jsonb;
  v_position int := 0;
begin
  if not is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  -- One save at a time: two tabs of the admin, or a save and a publication, wait for each other.
  select * into v_evening from express_evenings where id = p_evening for update;
  if not found then
    raise exception 'no such evening' using errcode = 'P0002';
  end if;
  if v_evening.published_at is not null then
    raise exception 'the evening is published' using errcode = 'FT090';
  end if;
  if jsonb_typeof(coalesce(p_events, '[]')) <> 'array'
     or jsonb_array_length(coalesce(p_events, '[]')) > coalesce(p_event_count, 0) then
    raise exception 'more events than the evening has' using errcode = 'FT091';
  end if;
  update express_evenings set budget = p_budget, event_count = p_event_count where id = p_evening;
  delete from express_events where evening_id = p_evening;
  for v_event in select * from jsonb_array_elements(coalesce(p_events, '[]')) loop
    v_position := v_position + 1;
    if not exists (select 1 from events e
                   where e.id = (v_event ->> 'event_id')::uuid
                     and e.competition_id = v_evening.competition_id) then
      raise exception 'an event of another competition' using errcode = 'FT091';
    end if;
    if exists (select 1 from express_events
               where evening_id = p_evening and event_id = (v_event ->> 'event_id')::uuid) then
      raise exception 'the same event twice' using errcode = 'FT091';
    end if;
    insert into express_events (evening_id, event_id, position)
    values (p_evening, (v_event ->> 'event_id')::uuid, v_position);
    if jsonb_array_length(coalesce(v_event -> 'prices', '[]')) > 6 then
      raise exception 'more than 6 athletes in an event' using errcode = 'FT092';
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(v_event -> 'prices', '[]')) p
               where not exists (select 1 from entries en
                                 where en.event_id = (v_event ->> 'event_id')::uuid
                                   and en.athlete_id = (p ->> 'athlete_id')::uuid)) then
      raise exception 'an athlete not entered in the event' using errcode = 'FT092';
    end if;
    insert into express_prices (evening_id, event_id, athlete_id, price)
    select p_evening, (v_event ->> 'event_id')::uuid, (p ->> 'athlete_id')::uuid, (p ->> 'price')::int
    from jsonb_array_elements(coalesce(v_event -> 'prices', '[]')) p;
  end loop;
end $$;
revoke execute on function admin_save_express_evening(uuid, int, int, jsonb) from public, anon;
grant execute on function admin_save_express_evening(uuid, int, int, jsonb) to authenticated;

-- How many teams (one priced athlete per event) fit in the evening's credits, and how many do not
-- (expressTeamCounts in src/domain/manager-express.ts).
create function private.express_team_counts(p_evening uuid, out within bigint, out over bigint)
language sql stable security definer set search_path = public as $$
  with recursive ev as (
    select event_id, row_number() over (order by position) as n
    from express_events where evening_id = p_evening
  ), teams(n, total) as (
    select 0::bigint, 0
    union all
    select t.n + 1, t.total + p.price
    from teams t
    join ev on ev.n = t.n + 1
    join express_prices p on p.evening_id = p_evening and p.event_id = ev.event_id
  )
  select count(*) filter (where total <= v.budget), count(*) filter (where total > v.budget)
  from teams, express_evenings v
  where v.id = p_evening and teams.n = (select count(*) from ev) and teams.n > 0
$$;
revoke execute on function private.express_team_counts(uuid) from public, anon, authenticated;

-- Publishes a complete evening: its lock is the start of its first event, and nothing changes any
-- more. Refused with the first problem found (error codes above).
create function admin_publish_express_evening(p_evening uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_evening express_evenings%rowtype;
  v_lock timestamptz;
  v_counts record;
begin
  if not is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  select * into v_evening from express_evenings where id = p_evening for update;
  if not found then
    raise exception 'no such evening' using errcode = 'P0002';
  end if;
  if v_evening.published_at is not null then
    raise exception 'the evening is published' using errcode = 'FT090';
  end if;
  if (select count(*) from express_events where evening_id = p_evening) <> v_evening.event_count then
    raise exception 'the evening lacks events' using errcode = 'FT091';
  end if;
  -- With 3 events: one of each family of the three-family Manager (sprint, distance, field).
  if v_evening.event_count = 3 and (
       select count(distinct f.family) from express_events x
       join events e on e.id = x.event_id
       join disciplines d on d.name = e.discipline
       cross join lateral (select family from unnest(array['sprint', 'distance', 'field']) family
                           where private.manager_in_family(family, d.family)) f
       where x.evening_id = p_evening) <> 3 then
    raise exception 'a sprint, a distance race and a field event' using errcode = 'FT091';
  end if;
  if exists (select 1 from express_events x
             where x.evening_id = p_evening
               and (select count(*) from express_prices p
                    where p.evening_id = p_evening and p.event_id = x.event_id) not between 5 and 6) then
    raise exception 'an event lacks priced athletes' using errcode = 'FT092';
  end if;
  select min(e.starts_at) into v_lock
  from express_events x join events e on e.id = x.event_id where x.evening_id = p_evening;
  if v_lock <= now() then
    raise exception 'the first event has started' using errcode = 'FT094';
  end if;
  select * into v_counts from private.express_team_counts(p_evening);
  if v_counts.within < 2 or v_counts.over < 1 then
    raise exception 'no real choice' using errcode = 'FT093';
  end if;
  update express_evenings set lock_at = v_lock, published_at = now() where id = p_evening;
  return v_lock;
end $$;
revoke execute on function admin_publish_express_evening(uuid) from public, anon;
grant execute on function admin_publish_express_evening(uuid) to authenticated;
