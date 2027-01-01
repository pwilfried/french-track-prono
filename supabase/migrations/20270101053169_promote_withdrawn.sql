-- #3169: qualifying a round again no longer puts back an athlete the admin took off the start list
-- of the next one (withdrawn). The admin puts them back from that start list (set_start_list).
--
-- - promote_to_next_round skips the athletes of entry_withdrawals.
-- - set_start_list also keeps in entry_withdrawals who leaves an event a round leads to before any
--   prediction: it only kept those who left once players had predicted.
create or replace function promote_to_next_round(p_event uuid, p_top int) returns int
language plpgsql security invoker set search_path = public as $$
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

-- The rest of set_start_list is its definition in force.
do $$
declare
  v_def text := pg_get_functiondef('set_start_list(uuid,jsonb,uuid[])'::regprocedure);
  v_from constant text := 'where exists (select 1 from predictions p where p.event_id = p_event)';
begin
  if (length(v_def) - length(replace(v_def, v_from, ''))) / length(v_from) <> 1 then
    raise exception 'passage not found once: %', v_from;
  end if;
  execute replace(v_def, v_from, v_from || '
     -- Qualifying the round again must not put them back (#3169).
     or exists (select 1 from events r where r.parent_id = p_event)');
end $$;
