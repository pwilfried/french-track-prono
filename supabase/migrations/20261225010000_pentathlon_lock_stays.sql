-- #2339: the lock of a published pentathlon follows the start of the first event only until that
-- event starts (boards/1833). admin_update_event may still change the time of a started event, and
-- a started event may be deleted: `pentathlon_lock_at` then moved back into the future and the
-- answers reopened. The start that has passed is now kept in `pentathlons.locked_at`, and wins.

-- When the first event started; null until an event already started is moved or deleted.
alter table pentathlons add column locked_at timestamptz;

create or replace function pentathlon_lock_at(p_competition uuid) returns timestamptz
language sql stable set search_path = public as $$
  select coalesce((select locked_at from pentathlons where competition_id = p_competition),
                  (select min(starts_at) from events where competition_id = p_competition))
$$;
revoke execute on function pentathlon_lock_at(uuid) from public, anon;
grant execute on function pentathlon_lock_at(uuid) to authenticated;

-- Keeps the start of a started event that moves or goes (the earliest one, when several do).
-- Security definer: whoever moves the event, nobody writes `pentathlons` directly.
create function private.pentathlon_lock_stays() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update pentathlons set locked_at = least(locked_at, old.starts_at)
  where competition_id = old.competition_id and published_at is not null
    and (locked_at is null or locked_at > old.starts_at);
  return null;
end $$;
revoke execute on function private.pentathlon_lock_stays() from public, anon, authenticated;
create trigger trg_pentathlon_lock_stays_moved after update of starts_at on events
  for each row when (old.starts_at <= now() and old.starts_at is distinct from new.starts_at)
  execute function private.pentathlon_lock_stays();
create trigger trg_pentathlon_lock_stays_deleted after delete on events
  for each row when (old.starts_at <= now())
  execute function private.pentathlon_lock_stays();

-- As in 20261225000000_pentathlon_questions.sql, but a published pentathlon also takes its passed
-- lock: set once or moved earlier, never lifted nor moved later.
create or replace function private.pentathlon_frozen() returns trigger
language plpgsql set search_path = public as $$
declare
  v_competition uuid := case when tg_op = 'INSERT' then new.competition_id else old.competition_id end;
  v_frozen      boolean;
begin
  if tg_table_name = 'pentathlons' then
    v_frozen := tg_op <> 'INSERT' and old.published_at is not null;
  else
    v_frozen := exists (select 1 from pentathlons
                        where competition_id = v_competition and published_at is not null);
  end if;
  if tg_op = 'DELETE' then
    -- Deleting the competition takes its pentathlon along.
    if not v_frozen or not exists (select 1 from competitions where id = v_competition) then
      return old;
    end if;
  elsif not v_frozen
        or (tg_op = 'UPDATE' and tg_table_name = 'bonus_questions'
            and (to_jsonb(new) - 'correct_answer') = (to_jsonb(old) - 'correct_answer'))
        or (tg_op = 'UPDATE' and tg_table_name = 'pentathlons'
            and (to_jsonb(new) - 'locked_at') = (to_jsonb(old) - 'locked_at')
            and (to_jsonb(new) ->> 'locked_at')::timestamptz
                <= coalesce((to_jsonb(old) ->> 'locked_at')::timestamptz, now())) then
    return new;
  end if;
  raise exception 'a published pentathlon does not change' using errcode = 'FT103';
end $$;
revoke execute on function private.pentathlon_frozen() from public, anon, authenticated;
