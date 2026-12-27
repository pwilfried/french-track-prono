-- #2548: a competition is scored with the scale in force at its first lock (#1309), but that lock was
-- read from its events every time: moving, deleting or adding an event under way changed the scale.
-- Once passed, the first lock is now kept in `competitions.first_lock_at`, and wins. Until then the
-- competition follows its events; so does a draft, which nobody has seen (its dates may be mistyped).
-- The competitions already under way or over keep their scale: their first lock is kept, as it
-- stands today, at the next change of their events. The same rule in the app: src/domain/scale.ts.

-- Null until an event is added, moved or deleted after the first lock.
alter table competitions add column first_lock_at timestamptz;

-- The first lock of a competition: the one kept, else the earliest of its events; null without any.
create function private.first_lock(p_competition uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select first_lock_at from competitions where id = p_competition),
                  (select min(lock_at) from events where competition_id = p_competition))
$$;
revoke execute on function private.first_lock(uuid) from public, anon, authenticated;

-- Keeps the first lock as it was before the statement, when it had passed. By statement and not by
-- row: a statement that moves several events must not take a lock it has just written for the first.
create function private.keep_first_lock() returns trigger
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
      select competition_id, lock_at from unnest(v_before)
      union all
      select competition_id, lock_at from events
      where competition_id in (select competition_id from unnest(v_before || v_after))
        and id not in (select id from unnest(v_after))
    ) e
    group by e.competition_id
  ) f
  where c.id = f.competition_id and c.first_lock_at is null and not c.is_draft and f.at <= now();
  return null;
end $$;
revoke execute on function private.keep_first_lock() from public, anon, authenticated;
-- One trigger for each operation: a transition table allows neither several nor a list of columns.
create trigger trg_keep_first_lock_added after insert on events
  referencing new table as new_events
  for each statement execute function private.keep_first_lock();
create trigger trg_keep_first_lock_moved after update on events
  referencing old table as old_events new table as new_events
  for each statement execute function private.keep_first_lock();
create trigger trg_keep_first_lock_deleted after delete on events
  referencing old table as old_events
  for each statement execute function private.keep_first_lock();

-- As in 20261225131309_scale_per_competition.sql, with the first lock kept.
create or replace function competition_scale(p_competition text)
returns table (key text, value numeric)
language sql stable security definer set search_path = public as $$
  select distinct on (v.key) v.key, v.value
  from competitions c
  cross join lateral (select coalesce(private.first_lock(c.id), 'infinity') as at) first_lock
  join scale_versions v on v.corrects is null or v.corrects = c.id
  where c.slug = p_competition
  -- A correction first, the latest; then the latest saved in time; then the first saved too late.
  order by v.key, v.corrects is null,
           case when v.corrects is null and v.saved_at >= first_lock.at then v.id else -v.id end
$$;
revoke execute on function competition_scale(text) from public, anon;
grant execute on function competition_scale(text) to anon, authenticated;

-- As in 20261225131309_scale_per_competition.sql, with the first lock kept: a competition whose
-- events were all put off is still under way, and its scale can still be corrected.
create or replace function admin_correct_scale(p_competition text, p_rules jsonb, p_reason text,
                                    p_title text, p_subtitle text, p_notify boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions;
  v_before jsonb;
  v_reason text := nullif(btrim(p_reason), '');
  v_rule record;
begin
  if not is_admin() then
    raise exception 'only an admin can correct the scale' using errcode = '42501';
  end if;
  if v_reason is null or length(v_reason) > 200
     or jsonb_typeof(p_rules) is distinct from 'object' or p_rules = '{}'
     or exists (select 1 from jsonb_each(p_rules) r where jsonb_typeof(r.value) <> 'number') then
    raise exception 'invalid correction' using errcode = '22023';
  end if;
  select * into v_competition from competitions where slug = p_competition;
  if not found then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  if v_competition.ends_on < (now() at time zone 'Europe/Paris')::date
     or coalesce(private.first_lock(v_competition.id) > now(), true) then
    raise exception 'the competition is not under way' using errcode = 'FT126';
  end if;
  select jsonb_object_agg(s.key, s.value) into v_before
  from competition_scale(p_competition) s where p_rules ? s.key;
  for v_rule in select r.key, r.value::numeric as value from jsonb_each_text(p_rules) r order by r.key
  loop
    perform private.write_scoring_rule(v_rule.key, v_rule.value);
    insert into scale_versions (key, value, corrects)
    values (v_rule.key, v_rule.value, v_competition.id);
  end loop;
  perform private.log_admin_change('set_rule', null,
    jsonb_build_object('competition', p_competition, 'rules', p_rules),
    v_before, p_rules, false, v_reason);
  perform admin_publish_announcement('scale', p_title, p_subtitle, '/regles', p_notify);
end $$;
revoke execute on function admin_correct_scale(text, jsonb, text, text, text, boolean)
  from public, anon;
grant execute on function admin_correct_scale(text, jsonb, text, text, text, boolean)
  to authenticated;
