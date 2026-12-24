-- #2410 (v0.66.1), found by the v0.66 break check (#2298): a published Manager express evening is
-- frozen (FT090), but its events and prices still went with the cascades of the events and entries
-- they point to.
--
-- - An event of a published evening is not deleted before the evening's lock (FT100): the evening
--   would keep its number of events with one missing, and no team could be saved any more. After
--   the lock, deleting it calls it off: its picks go with it and it scores for nobody (#2041). The
--   deletion of the whole competition still takes its evenings with it (a cascade, one trigger
--   level deeper).
-- - An athlete of a published evening who leaves the start list (set_start_list) is a withdrawal:
--   their entry stays, with a DNS performance. Before the lock, the player is asked to replace them
--   (save_express_team refuses them, FT098); after it, they score 0. Picks, prices and the credits
--   spent stay as the player saw them. The deletion of the event or of the athlete (cascades) is
--   left as it was.
-- - Merging two athletes moves the duplicate's Manager express prices and picks to the athlete kept,
--   instead of deleting them with the duplicate's entries.
-- Error code: FT100 an event of a published Manager express evening, before its lock.

create function private.keep_express_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() = 1
     and exists (select 1 from express_events x
                 join express_evenings v on v.id = x.evening_id
                 where x.event_id = old.id and v.published_at is not null and v.lock_at > now()) then
    raise exception 'an event of a published Manager express evening' using errcode = 'FT100';
  end if;
  return old;
end $$;
revoke execute on function private.keep_express_event() from public, anon, authenticated;
create trigger trg_keep_express_event before delete on events
  for each row execute function private.keep_express_event();

-- An entry priced in a published evening, deleted by a statement (not by a cascade): it stays, and
-- the athlete is entered as a withdrawal (DNS) instead.
create function private.express_entry_withdraws() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() = 1
     and exists (select 1 from express_prices p
                 join express_evenings v on v.id = p.evening_id
                 where p.event_id = old.event_id and p.athlete_id = old.athlete_id
                   and v.published_at is not null) then
    insert into event_performances (event_id, athlete_id, status)
    values (old.event_id, old.athlete_id, 'dns')
    on conflict (event_id, athlete_id) do update
      set status = 'dns', place = null, mark = null, records = '{}';
    return null;
  end if;
  return old;
end $$;
revoke execute on function private.express_entry_withdraws() from public, anon, authenticated;
create trigger trg_express_entry_withdraws before delete on entries
  for each row execute function private.express_entry_withdraws();

-- The merge (20261218190000_athlete_race_counts.sql), with the Manager express rows of the
-- duplicate set aside before its entries go, then given to the athlete kept. The two never meet in
-- the same event (private.athlete_merge_conflicts), so nothing collides.
create or replace function admin_merge_athlete(p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_prices jsonb;
  v_picks jsonb;
  v_slug text;
begin
  if not is_admin() then
    raise exception 'only an admin can merge athletes' using errcode = '42501';
  end if;
  if p_from is distinct from p_into and exists (select 1 from athletes where id = p_into) then
    insert into race_history_entries (meeting_id, athlete_id, event)
    select meeting_id, p_into, event from race_history_entries where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
    select p_into, season, race_level, delta from athlete_race_adjustments
    where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
    select p_into, discipline, kind, mark, meeting_id from athlete_record_proposals
    where athlete_id = p_from
    on conflict do nothing;
  end if;

  select coalesce(jsonb_agg(to_jsonb(p)), '[]') into v_prices
  from express_prices p where p.athlete_id = p_from and p_from is distinct from p_into;
  select coalesce(jsonb_agg(to_jsonb(p)), '[]') into v_picks
  from express_picks p where p.athlete_id = p_from and p_from is distinct from p_into;
  alter table express_prices disable trigger trg_freeze_express_prices;
  -- Their picks go with them, and come back below.
  delete from express_prices where athlete_id = p_from and p_from is distinct from p_into;

  v_slug := private.merge_athlete(p_from, p_into);

  insert into express_prices (evening_id, event_id, athlete_id, price)
  select (p ->> 'evening_id')::uuid, (p ->> 'event_id')::uuid, p_into, (p ->> 'price')::int
  from jsonb_array_elements(v_prices) p;
  insert into express_picks (evening_id, user_id, event_id, athlete_id)
  select (p ->> 'evening_id')::uuid, (p ->> 'user_id')::uuid, (p ->> 'event_id')::uuid, p_into
  from jsonb_array_elements(v_picks) p;
  alter table express_prices enable trigger trg_freeze_express_prices;
  return v_slug;
end $$;
revoke execute on function admin_merge_athlete(uuid, uuid) from public, anon;
grant execute on function admin_merge_athlete(uuid, uuid) to authenticated;
