-- #3191: qualifying a round again put back an athlete the programme PDF had taken off the next one,
-- or whom another admin was taking off at the same second.
--
-- - private.keep_withdrawals: who leaves a start list is kept in entry_withdrawals by one rule, for
--   set_start_list and, from now on, admin_import_program.
-- - admin_import_program puts back an athlete who had left, even when a published Manager express
--   evening kept their entry, and logs what its undo needs: every athlete it took off, and since
--   when those it put back had left.
-- - private.undo_program_import gives these withdrawals back, and lifts those the import made.
-- - promote_to_next_round locks the next round before it reads who left it. Security definer, like
--   set_start_list: no policy lets a session lock an event, « for update » would find no row.
create function private.keep_withdrawals(p_event uuid, p_athletes uuid[]) returns void
language sql security definer set search_path = public as $$
  insert into entry_withdrawals (event_id, athlete_id)
  select p_event, x from unnest(p_athletes) x
  where exists (select 1 from predictions p where p.event_id = p_event)
     -- Qualifying the round again must not put them back (#3169).
     or exists (select 1 from events r where r.parent_id = p_event)
     -- Kept by a published Manager express evening.
     or exists (select 1 from entries en where en.event_id = p_event and en.athlete_id = x)
  on conflict do nothing
$$;
revoke execute on function private.keep_withdrawals(uuid, uuid[]) from public, anon, authenticated;

create or replace function promote_to_next_round(p_event uuid, p_top int) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_next uuid;
  added int;
begin
  if not is_admin() then
    raise exception 'only an admin can promote athletes' using errcode = '42501';
  end if;
  select parent_id into v_next from events where id = p_event;
  if v_next is null then
    raise exception 'this round leads to no other round' using errcode = 'FT002';
  end if;
  -- An admin taking an athlete off holds the event: their withdrawal is read below.
  perform 1 from events where id = v_next for update;
  insert into entries (event_id, athlete_id, season_best)
  select v_next, r.athlete_id, r.mark
  from results r where r.event_id = p_event and r.rank <= p_top
    and not exists (select 1 from entry_withdrawals w
                    where w.event_id = v_next and w.athlete_id = r.athlete_id)
  on conflict (event_id, athlete_id) do nothing;
  get diagnostics added = row_count;
  perform private.log_admin_action('set_start_list', v_next,
    jsonb_build_object('promoted_from', p_event, 'top', p_top));
  return added;
end $$;
revoke execute on function promote_to_next_round(uuid, int) from public, anon;
grant execute on function promote_to_next_round(uuid, int) to authenticated;

-- The rest of these three functions is their definition in force.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['set_start_list(uuid,jsonb,uuid[])',
          'insert into entry_withdrawals (event_id, athlete_id)
  select p_event, x from unnest(v_leaving) x
  where exists (select 1 from predictions p where p.event_id = p_event)
     -- Qualifying the round again must not put them back (#3169).
     or exists (select 1 from events r where r.parent_id = p_event)
     -- Kept by a published Manager express evening.
     or exists (select 1 from entries en where en.event_id = p_event and en.athlete_id = x)
  on conflict do nothing;',
          'perform private.keep_withdrawals(p_event, v_leaving);'],
    array['admin_import_program(text,jsonb,jsonb)',
          'v_rows int;',
          'v_rows int;
  v_season_best text;
  v_withdrawn_at timestamptz;'],
    array['admin_import_program(text,jsonb,jsonb)',
          'with d as (
          delete from entries x where x.event_id = v_event and x.athlete_id = v_athlete
          returning x.event_id, x.athlete_id, x.season_best
        )
        select v_removed || coalesce(jsonb_agg(jsonb_build_object(
                 ''event'', d.event_id, ''athlete'', d.athlete_id, ''season_best'', d.season_best)), ''[]'')
        into v_removed from d;',
          'select x.season_best into v_season_best from entries x
        where x.event_id = v_event and x.athlete_id = v_athlete
          and not exists (select 1 from entry_withdrawals w
                          where w.event_id = v_event and w.athlete_id = v_athlete);
        -- Not on the list, or already taken off it.
        continue when not found;
        delete from entries x where x.event_id = v_event and x.athlete_id = v_athlete;
        perform private.keep_withdrawals(v_event, array[v_athlete]);
        v_removed := v_removed || jsonb_build_array(jsonb_build_object(
          ''event'', v_event, ''athlete'', v_athlete, ''season_best'', v_season_best));'],
    array['admin_import_program(text,jsonb,jsonb)',
          'insert into entries (event_id, athlete_id) values (v_event, v_athlete) on conflict do nothing;',
          'v_withdrawn_at := (select w.withdrawn_at from entry_withdrawals w
                         where w.event_id = v_event and w.athlete_id = v_athlete);
      -- An entry kept by a published Manager express evening is written again: its triggers put the
      -- athlete back on the list.
      insert into entries (event_id, athlete_id) values (v_event, v_athlete)
      on conflict (event_id, athlete_id) do update set season_best = entries.season_best
        where v_withdrawn_at is not null;'],
    array['admin_import_program(text,jsonb,jsonb)',
          'v_added := v_added || jsonb_build_array(jsonb_build_object(''event'', v_event,
                                                                     ''athlete'', v_athlete));',
          'v_added := v_added || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
            ''event'', v_event, ''athlete'', v_athlete, ''withdrawn_at'', v_withdrawn_at)));'],
    array['private.undo_program_import(admin_actions)',
          'delete from events where id = any (v_events);',
          'delete from events where id = any (v_events);
  -- Who had left before the import put them back has left again.
  insert into entry_withdrawals (event_id, athlete_id, withdrawn_at)
  select (x ->> ''event'')::uuid, (x ->> ''athlete'')::uuid, (x ->> ''withdrawn_at'')::timestamptz
  from jsonb_array_elements(v.payload -> ''entries'') x
  where x ? ''withdrawn_at''
    and exists (select 1 from events e where e.id = (x ->> ''event'')::uuid)
    and exists (select 1 from athletes a where a.id = (x ->> ''athlete'')::uuid)
  on conflict do nothing;'],
    array['private.undo_program_import(admin_actions)',
          'on conflict do nothing;
  -- A time moved',
          '-- Kept by a published Manager express evening: written again, its triggers put them back.
  on conflict (event_id, athlete_id) do update set season_best = entries.season_best
    where exists (select 1 from entry_withdrawals w
                  where w.event_id = entries.event_id and w.athlete_id = entries.athlete_id);
  -- A time moved']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %: %', v_change[1], v_change[2];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
