-- #2565: a date mistyped in the past, once corrected, was kept as the first lock of a published
-- competition (#2548), which then had the scale of that day. No player ever lived a lock typed once
-- its time was over: only the locks written before their time (or at that very moment, as a result
-- entered early does) are kept now. Until it is corrected, the mistyped date still counts, like any
-- event. The same rule in the fake: src/infra/in-memory/competition-admin-repository.ts.

-- The events already there count as typed in time: when their lock was written is not known.
alter table events add column lock_typed_late boolean not null default false;

create function private.mark_late_lock() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.lock_at is distinct from old.lock_at then
    new.lock_typed_late := new.lock_at < now();
  end if;
  return new;
end $$;
revoke execute on function private.mark_late_lock() from public, anon, authenticated;
create trigger trg_mark_late_lock before insert or update of lock_at on events
  for each row execute function private.mark_late_lock();

-- As in 20261225172548_scale_first_lock_stays.sql, without the locks typed late.
create or replace function private.keep_first_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_before events[] := '{}';
  v_after  events[] := '{}';
begin
  if tg_op <> 'INSERT' then
    select coalesce(array_agg(o), '{}') into v_before from old_events o;
  end if;
  if tg_op <> 'DELETE' then
    select coalesce(array_agg(n), '{}') into v_after from new_events n;
  end if;
  update competitions c set first_lock_at = f.at
  from (
    select e.competition_id, min(e.lock_at) as at
    from (
      select competition_id, lock_at, lock_typed_late from unnest(v_before)
      union all
      select competition_id, lock_at, lock_typed_late from events
      where competition_id in (select competition_id from unnest(v_before || v_after))
        and id not in (select id from unnest(v_after))
    ) e
    where not e.lock_typed_late
    group by e.competition_id
  ) f
  where c.id = f.competition_id and c.first_lock_at is null and not c.is_draft and f.at <= now();
  return null;
end $$;
revoke execute on function private.keep_first_lock() from public, anon, authenticated;
