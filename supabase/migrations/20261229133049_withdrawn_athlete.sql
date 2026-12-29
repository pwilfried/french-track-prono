-- #3049: an admin takes an athlete already predicted off a start list (withdrawn, not qualified),
-- as long as the event is not locked. An athlete of the result still stays.
--
-- - set_start_list and admin_import_start_list take the athletes the admin confirmed: an athlete a
--   player picked leaves only when named there (FT141 otherwise, nothing changes). Once the event is
--   locked they stay (23503). admin_start_list_picks says how many players picked each athlete.
-- - The podiums keep their pick: a null would mean « autre athlète ». The foreign key of the picks
--   goes from the start list to the athletes, and trg_prediction_picks_entered refuses a new pick
--   out of the start list, with the same code (23503) and lock as the key did.
-- - Their odds go with them, so they are no longer proposed.
-- - entry_withdrawals keeps who left an event that had predictions, so that their name stays
--   readable on the podiums. Everybody reads it, so it holds every athlete who left, picked or not:
--   before the lock it must not tell whom somebody picked. An athlete of a published Manager express
--   evening keeps their entry (#2410): they are there too. Back on the start list, they leave it.
-- Error code: FT141 an athlete already predicted, not confirmed.

create table entry_withdrawals (
  event_id uuid not null references events(id) on delete cascade,
  athlete_id uuid not null references athletes(id) on delete cascade,
  withdrawn_at timestamptz not null default now(),
  primary key (event_id, athlete_id)
);
create index entry_withdrawals_athlete_id_idx on entry_withdrawals (athlete_id);
alter table entry_withdrawals enable row level security;
revoke all on entry_withdrawals from anon, authenticated;
-- A visitor (anon) reads it as they read the start list: names on the podiums once locked.
grant select on entry_withdrawals to anon, authenticated;
create policy read_published on entry_withdrawals for select to anon, authenticated
  using (exists (select 1 from events e join competitions c on c.id = e.competition_id
                 where e.id = entry_withdrawals.event_id and not c.is_draft));
create policy admin_read_drafts on entry_withdrawals for select to authenticated
  using ((select is_admin()));

create function private.entry_back_on_list() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from entry_withdrawals where event_id = new.event_id and athlete_id = new.athlete_id;
  return null;
end $$;
revoke execute on function private.entry_back_on_list() from public, anon, authenticated;
create trigger trg_entry_back_on_list after insert or update of season_best on entries
  for each row execute function private.entry_back_on_list();

alter table predictions
  drop constraint predictions_event_id_p1_fkey,
  drop constraint predictions_event_id_p2_fkey,
  drop constraint predictions_event_id_p3_fkey,
  add constraint predictions_p1_fkey foreign key (p1) references athletes(id),
  add constraint predictions_p2_fkey foreign key (p2) references athletes(id),
  add constraint predictions_p3_fkey foreign key (p3) references athletes(id);

-- After the row, like the foreign key it replaces: the event is locked first, then the entrants.
create function private.prediction_picks_entered() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from entries en
  where en.event_id = new.event_id and en.athlete_id in (new.p1, new.p2, new.p3)
  order by en.athlete_id for key share;
  if exists (
    select 1 from unnest(array[new.p1, new.p2, new.p3]) as pick(athlete_id)
    where pick.athlete_id is not null
      and (not exists (select 1 from entries en
                       where en.event_id = new.event_id and en.athlete_id = pick.athlete_id)
           or exists (select 1 from entry_withdrawals w
                      where w.event_id = new.event_id and w.athlete_id = pick.athlete_id))
  ) then
    raise exception 'a pick is not in the entries of the event' using errcode = '23503';
  end if;
  return null;
end $$;
revoke execute on function private.prediction_picks_entered() from public, anon, authenticated;
create trigger trg_prediction_picks_entered
  after insert or update of event_id, p1, p2, p3 on predictions
  for each row execute function private.prediction_picks_entered();

-- The athletes of the start list named on at least one podium, with how many players named them.
create function private.start_list_picks(p_event uuid) returns table (athlete_id uuid, players int)
language sql stable security definer set search_path = public as $$
  select en.athlete_id, count(*)::int
  from entries en
  join predictions p on p.event_id = en.event_id and en.athlete_id in (p.p1, p.p2, p.p3)
  where en.event_id = p_event
    and not exists (select 1 from entry_withdrawals w
                    where w.event_id = en.event_id and w.athlete_id = en.athlete_id)
  group by en.athlete_id
$$;
revoke execute on function private.start_list_picks(uuid) from public, anon, authenticated;

create function admin_start_list_picks(p_event uuid)
returns table (athlete_id uuid, name text, players int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin counts the picks of a start list' using errcode = '42501';
  end if;
  return query
    select k.athlete_id, a.name::text, k.players
    from private.start_list_picks(p_event) k join athletes a on a.id = k.athlete_id
    order by k.players desc, a.name;
end $$;
revoke execute on function admin_start_list_picks(uuid) from public, anon;
grant execute on function admin_start_list_picks(uuid) to authenticated;

-- Security definer: the podiums of the players are hidden from the admin's session before the lock.
drop function set_start_list(uuid, jsonb);
create function set_start_list(p_event uuid, p_entries jsonb, p_confirmed uuid[] default '{}')
returns void
language plpgsql security definer set search_path = public as $$
declare
  kept uuid[] := array(select (e ->> 'athlete_id')::uuid from jsonb_array_elements(p_entries) e);
  v_leaving uuid[];
  v_picked uuid[];
  v_lock timestamptz;
begin
  if not is_admin() then
    raise exception 'only an admin can enter a start list' using errcode = '42501';
  end if;
  -- A prediction being saved holds the event: it is counted below, or refused after this change.
  select lock_at into v_lock from events where id = p_event for update;
  if exists (select 1 from results r where r.event_id = p_event and r.athlete_id <> all (kept)) then
    raise exception 'an athlete of the result cannot leave the start list' using errcode = '23503';
  end if;
  v_picked := array(select k.athlete_id from private.start_list_picks(p_event) k
                    where k.athlete_id <> all (kept));
  if cardinality(v_picked) > 0 then
    if v_lock <= now() then
      raise exception 'an athlete predicted cannot leave a locked event' using errcode = '23503';
    end if;
    if not v_picked <@ coalesce(p_confirmed, '{}') then
      raise exception 'an athlete already predicted leaves once confirmed' using errcode = 'FT141';
    end if;
  end if;

  v_leaving := array(select athlete_id from entries
                     where event_id = p_event and athlete_id <> all (kept));
  delete from entries where event_id = p_event and athlete_id = any (v_leaving);
  insert into entry_withdrawals (event_id, athlete_id)
  select p_event, x from unnest(v_leaving) x
  where exists (select 1 from predictions p where p.event_id = p_event)
     -- Kept by a published Manager express evening.
     or exists (select 1 from entries en where en.event_id = p_event and en.athlete_id = x)
  on conflict do nothing;
  -- Odds are frozen once the event is locked. « Autre athlète » alone is no odds: they are to set.
  if v_lock > now() then
    delete from event_odds where event_id = p_event and athlete_id = any (v_leaving);
    delete from event_odds o where o.event_id = p_event
      and cardinality(v_leaving) > 0
      and not exists (select 1 from event_odds k
                      where k.event_id = p_event and k.athlete_id is not null);
  end if;

  insert into entries (event_id, athlete_id, season_best)
  select p_event, (e ->> 'athlete_id')::uuid, nullif(e ->> 'season_best', '')
  from jsonb_array_elements(p_entries) e
  on conflict (event_id, athlete_id) do update set season_best = excluded.season_best;
  perform private.log_admin_action('set_start_list', p_event, p_entries);
end $$;
revoke execute on function set_start_list(uuid, jsonb, uuid[]) from public, anon;
grant execute on function set_start_list(uuid, jsonb, uuid[]) to authenticated;

-- The import passes the confirmation on; the rest is its definition in force.
do $$
declare
  v_def text := pg_get_functiondef('admin_import_start_list(uuid,jsonb,jsonb)'::regprocedure);
  v_change text[];
begin
  foreach v_change slice 1 in array array[
    array['p_athletes jsonb)', 'p_athletes jsonb, p_confirmed uuid[] default ''{}'')'],
    array['perform set_start_list(p_event, v_entries);',
          'perform set_start_list(p_event, v_entries, p_confirmed);']]
  loop
    if (length(v_def) - length(replace(v_def, v_change[1], ''))) / length(v_change[1]) <> 1 then
      raise exception 'passage not found once: %', v_change[1];
    end if;
    v_def := replace(v_def, v_change[1], v_change[2]);
  end loop;
  drop function admin_import_start_list(uuid, jsonb, jsonb);
  execute v_def;
end $$;
revoke execute on function admin_import_start_list(uuid, jsonb, jsonb, uuid[]) from public, anon;
grant execute on function admin_import_start_list(uuid, jsonb, jsonb, uuid[]) to authenticated;

-- Merging two athletes: the withdrawals follow like the entries, the picks of an athlete who left
-- too. Two athletes named on one podium are never merged: only the entries told it so far.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['private.merge_athlete(uuid,uuid)',
          'alter table predictions disable trigger trg_prediction_lock;',
          'alter table predictions disable trigger trg_prediction_lock;
  alter table predictions disable trigger trg_prediction_picks_entered;'],
    array['private.merge_athlete(uuid,uuid)',
          'alter table predictions enable trigger trg_prediction_lock;',
          'alter table predictions enable trigger trg_prediction_lock;
  alter table predictions enable trigger trg_prediction_picks_entered;'],
    array['private.merge_athlete(uuid,uuid)',
          'delete from entries where athlete_id = p_from;',
          'insert into entry_withdrawals (event_id, athlete_id, withdrawn_at)
  select w.event_id, p_into, w.withdrawn_at from entry_withdrawals w
  where w.athlete_id = p_from
    and (exists (select 1 from entries en where en.event_id = w.event_id and en.athlete_id = p_from)
         or not exists (select 1 from entries en where en.event_id = w.event_id and en.athlete_id = p_into))
  on conflict do nothing;
  delete from entries where athlete_id = p_from;'],
    array['private.athlete_merge_conflicts(uuid,uuid)',
          'where a.athlete_id = p_from
  union
  select distinct ''manager''',
          'where a.athlete_id = p_from
  union
  select distinct ''event'', c.name, e.discipline, e.gender::text, null::text
  from entry_withdrawals w
  join predictions p on p.event_id = w.event_id
    and p_from in (p.p1, p.p2, p.p3) and p_into in (p.p1, p.p2, p.p3)
  join events e on e.id = w.event_id
  join competitions c on c.id = e.competition_id
  where w.athlete_id in (p_from, p_into)
  union
  select distinct ''manager''']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %', v_change[1];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
