-- #2040 (v0.66), Manager express: the player builds a team for a published evening. One athlete
-- per event of the evening, from the athletes the admin priced, the total within the evening's
-- credits (express_evenings.budget, never written here). One team per player and per evening,
-- changed as often as they like until the common lock (express_evenings.lock_at). A withdrawal
-- announced before the lock (a DNS entered in event_performances) cannot be picked: the player
-- replaces the athlete; after the lock, the athlete scores 0 (#2041).
--
-- Tables written by nobody through the API, only by save_express_team below. A player reads their
-- own team; another player's team only once the evening is locked, and only if they share a league
-- (predictions or Manager). A visitor reads no team at all.
-- Error codes: 42501 not signed in or blocked; P0002 no such published evening; FT095 the evening is
-- locked; FT096 not one athlete for each event of the evening; FT097 an athlete the admin did not
-- price for that event; FT098 an athlete who withdrew; FT099 over the evening's credits.

create table express_teams (
  evening_id uuid not null references express_evenings(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  -- The credits spent: the prices are frozen once the evening is published (tiebreak, #2041).
  spent      int not null check (spent >= 0),
  saved_at   timestamptz not null default now(),
  primary key (evening_id, user_id)
);
create index on express_teams (user_id);

create table express_picks (
  evening_id uuid not null,
  user_id    uuid not null,
  event_id   uuid not null,
  athlete_id uuid not null,
  -- One athlete per event of the evening.
  primary key (evening_id, user_id, event_id),
  foreign key (evening_id, user_id) references express_teams(evening_id, user_id) on delete cascade,
  foreign key (evening_id, event_id, athlete_id)
    references express_prices(evening_id, event_id, athlete_id) on delete cascade
);
create index on express_picks (evening_id, event_id, athlete_id);

-- Whether the signed-in player may read this player's team of the evening: their own, or once the
-- evening is locked, a player who shares a league with them. Security definer: it reads the
-- memberships without their policies; a stored policy calls it by its oid (as is_blocked).
create function private.express_team_visible(p_evening uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user = auth.uid() or (
    exists (select 1 from express_evenings
            where id = p_evening and lock_at is not null and lock_at <= now())
    and (exists (select 1 from league_members mine
                 join league_members theirs on theirs.league_id = mine.league_id
                 where mine.user_id = auth.uid() and theirs.user_id = p_user)
         or exists (select 1 from manager_members mine
                    join manager_members theirs on theirs.league_id = mine.league_id
                    where mine.user_id = auth.uid() and theirs.user_id = p_user)))
$$;
revoke execute on function private.express_team_visible(uuid, uuid) from public, anon;
grant execute on function private.express_team_visible(uuid, uuid) to authenticated;

alter table express_teams enable row level security;
alter table express_picks enable row level security;
create policy read_visible on express_teams for select to authenticated
  using (private.express_team_visible(evening_id, user_id));
create policy read_visible on express_picks for select to authenticated
  using (private.express_team_visible(evening_id, user_id));
revoke all on express_teams, express_picks from anon;
revoke insert, update, delete, truncate on express_teams, express_picks from authenticated;

-- Saves the player's whole team at once ([{event_id, athlete_id}]): it replaces the one saved
-- before. Returns the credits spent. Refused with the first problem found (error codes above).
create function save_express_team(p_evening uuid, p_picks jsonb) returns int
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
  if v_evening.lock_at <= now() then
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
