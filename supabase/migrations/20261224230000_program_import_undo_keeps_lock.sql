-- #2460: « Tout annuler » of a program import never reopens a final. A time the import moved goes
-- back only while the final is open on both sides: its lock now and the lock it had before the
-- import are both still ahead. Once the lock of the import has passed (a result entered locks it at
-- once, #1063, or simply the time), the final keeps the time of the import and the rest of the
-- import is still undone; the former lock already passed would close the final early, so it keeps
-- the time of the import too. As in 20261224180000_admin_import_program.sql, but for this update.
create or replace function private.undo_program_import(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition uuid;
  v_events uuid[];
  v_athletes uuid[];
  v_used uuid[];
  v_keep uuid[] := '{}';
  fk record;
begin
  if v.payload ->> 'action' is distinct from 'import_program' then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  select id into v_competition from competitions where slug = v.payload ->> 'competition';
  if v_competition is null then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  select coalesce(array_agg((j #>> '{}')::uuid), '{}') into v_events
  from jsonb_array_elements(v.payload -> 'events') j;
  select coalesce(array_agg((j #>> '{}')::uuid), '{}') into v_athletes
  from jsonb_array_elements(v.payload -> 'athletes') j;

  if exists (select 1 from predictions p where p.event_id = any (v_events))
     or exists (select 1 from results r where r.event_id = any (v_events))
     or exists (select 1 from predictions p
                join jsonb_array_elements(v.payload -> 'entries') x
                  on p.event_id = (x ->> 'event')::uuid
                 and (x ->> 'athlete')::uuid in (p.p1, p.p2, p.p3))
     or exists (select 1 from results r
                join jsonb_array_elements(v.payload -> 'entries') x
                  on r.event_id = (x ->> 'event')::uuid and r.athlete_id = (x ->> 'athlete')::uuid) then
    raise exception 'changed since' using errcode = 'FT070';
  end if;

  delete from entries en using jsonb_array_elements(v.payload -> 'entries') x
  where en.event_id = (x ->> 'event')::uuid and en.athlete_id = (x ->> 'athlete')::uuid;
  delete from events where id = any (v_events);
  insert into entries (event_id, athlete_id, season_best)
  select (x ->> 'event')::uuid, (x ->> 'athlete')::uuid, x ->> 'season_best'
  from jsonb_array_elements(coalesce(v.payload -> 'removed', '[]')) x
  where exists (select 1 from events e where e.id = (x ->> 'event')::uuid)
    and exists (select 1 from athletes a where a.id = (x ->> 'athlete')::uuid)
  on conflict do nothing;
  -- A time moved by the import goes back, unless changed since, and only while the final is open
  -- on both sides: a lock that has passed is never put back in the future (#2460).
  update events e set starts_at = (m ->> 'starts_at')::timestamptz,
                      lock_at = (m ->> 'lock_at')::timestamptz
  from jsonb_array_elements(coalesce(v.payload -> 'moved', '[]')) m
  where e.id = (m ->> 'event')::uuid and e.starts_at = (m ->> 'new_starts_at')::timestamptz
    and e.lock_at > now() and (m ->> 'lock_at')::timestamptz > now();
  -- Athletes the import entered in the competition, on none of its start lists now, leave it.
  delete from competition_athletes ca
  using jsonb_array_elements(coalesce(v.payload -> 'entered', '[]')) j
  where ca.competition_id = v_competition and ca.athlete_id = (j #>> '{}')::uuid
    and not exists (select 1 from entries en join events e on e.id = en.event_id
                    where e.competition_id = v_competition and en.athlete_id = ca.athlete_id);

  -- The athletes it created, used nowhere else (another competition, a bid, a price…), go.
  if cardinality(v_athletes) > 0 then
    for fk in
      select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass
        and array_length(c.conkey, 1) = 1
        -- Written for them by the import itself: a name variant, the discipline of their entries.
        and c.conrelid::regclass::text not in ('athlete_name_variants', 'athlete_disciplines')
    loop
      execute format('select coalesce(array_agg(distinct %I), ''{}'') from %s where %I = any($1)',
                     fk.col, fk.tbl, fk.col)
        into v_used using v_athletes;
      v_keep := v_keep || v_used;
    end loop;
    delete from athletes where id = any (v_athletes) and id <> all (v_keep);
  end if;

  perform private.log_admin_change('edit_competition', null,
    jsonb_build_object('action', 'undo_import_program', 'competition', v.payload -> 'competition'),
    null, null, false);
end $$;
revoke execute on function private.undo_program_import(admin_actions) from public, anon, authenticated;
