-- #2604: a first event typed once its time was over, and left as is, gave its scale to the
-- competition only until the next change of its events: the first lock typed in time was then kept
-- (#2565) and took over, in the middle of the competition. A late lock typed before that first lock
-- now goes on counting as long as it stays in place. Corrected or deleted, it leaves its place to the
-- lock kept in `competitions.first_lock_at`, still only one typed in time. A late lock typed after
-- it never counts.

-- When the lock was typed. The events already there: today, the time they were typed is not known.
-- A late one among them counts only before a first lock to come, as until now.
alter table events add column lock_typed_at timestamptz not null default now();

create or replace function private.mark_late_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.lock_at is distinct from old.lock_at then
    new.lock_typed_late := new.lock_at < now();
    new.lock_typed_at := now();
  end if;
  return new;
end $$;
revoke execute on function private.mark_late_lock() from public, anon, authenticated;

-- The first lock that counts for the scale: the one kept, else the earliest typed in time; before
-- it, a late one already there by then. Null without any event nor lock kept.
create or replace function private.first_lock(p_competition uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  with in_time as (
    select coalesce((select first_lock_at from competitions where id = p_competition),
                    (select min(lock_at) from events
                     where competition_id = p_competition and not lock_typed_late)) as at
  )
  select least(t.at, (select min(e.lock_at) from events e
                      where e.competition_id = p_competition and e.lock_typed_late
                        and (t.at is null or e.lock_typed_at < t.at)))
  from in_time t
$$;
revoke execute on function private.first_lock(uuid) from public, anon, authenticated;
