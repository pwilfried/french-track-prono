-- #2055: the admin undoes the athletes a meeting import created. The import writes a reversible line
-- in the Historique (edit_athlete, action import_meeting) naming the athletes it created; the undo
-- removes only those, and only while nothing else uses them (a competition, a bid, a price…: the
-- line is then « changed since », FT070). Error codes as admin_undo_action: FT068 not reversible,
-- FT069 already undone, FT070 changed since; 42501 not an admin, P0002 unknown.

create or replace function admin_import_race_meeting(p_meeting uuid, p_name text, p_held_on date,
                                          p_level text, p_kind text, p_entries jsonb,
                                          p_records jsonb, p_athletes jsonb, p_variants jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_athletes jsonb := coalesce(p_athletes, '[]');
  v_variants jsonb := coalesce(p_variants, '[]');
  v_records jsonb := coalesce(p_records, '[]');
  made jsonb := '[]';
  v_entries jsonb;
  v_id uuid;
begin
  if not is_admin() then
    raise exception 'only an admin imports a meeting' using errcode = '42501';
  end if;
  if jsonb_typeof(v_athletes) <> 'array' or jsonb_typeof(v_variants) <> 'array'
     or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(v_records) <> 'array' then
    raise exception 'invalid meeting' using errcode = '22023';
  end if;

  if jsonb_array_length(v_athletes) > 0 then
    made := admin_create_athletes(v_athletes);
  end if;
  if jsonb_array_length(v_variants) > 0 then
    perform admin_add_athlete_name_variants(v_variants);
  end if;

  select coalesce(jsonb_agg(case when e ? 'new'
                                 then (e - 'new') || jsonb_build_object('athlete', m ->> 'athlete')
                                 else e end), '[]')
  into v_entries
  from jsonb_array_elements(p_entries) e
  left join jsonb_array_elements(made) m on e ? 'new' and m ->> 'index' = e ->> 'new';
  select coalesce(jsonb_agg(case when r ? 'new'
                                 then (r - 'new') || jsonb_build_object('athlete', m ->> 'athlete')
                                 else r end), '[]')
  into v_records
  from jsonb_array_elements(v_records) r
  left join jsonb_array_elements(made) m on r ? 'new' and m ->> 'index' = r ->> 'new';

  v_id := admin_save_race_meeting(p_meeting, p_name, p_held_on, p_level, p_kind, v_entries,
                                  v_records);
  if jsonb_array_length(made) > 0 then
    perform private.log_admin_change('edit_athlete', null,
      jsonb_build_object('action', 'import_meeting', 'meeting', v_id, 'name', p_name,
        'athletes', (select jsonb_agg(m ->> 'athlete') from jsonb_array_elements(made) m)),
      jsonb_build_object('created_athletes', 0),
      jsonb_build_object('created_athletes', jsonb_array_length(made)), true);
  end if;
  return v_id;
end $$;

-- The undo of an import line, called by admin_undo_action: removes the athletes it created.
create function private.undo_meeting_import(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
  fk record;
  v_used bigint;
begin
  if v.payload ->> 'action' is distinct from 'import_meeting' then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  select coalesce(array_agg((j #>> '{}')::uuid), '{}') into v_ids
  from jsonb_array_elements(v.payload -> 'athletes') j;
  -- Only what the import itself wrote may go with the athletes: its entries, the PB and SB it
  -- proposed, the name variants it kept. Any other row that points at them stops the undo.
  for fk in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.athletes'::regclass
      and array_length(c.conkey, 1) = 1
      and c.conrelid::regclass::text not in
        ('race_history_entries', 'athlete_record_proposals', 'athlete_name_variants')
  loop
    execute format('select count(*) from %s where %I = any($1)', fk.tbl, fk.col)
      into v_used using v_ids;
    if v_used > 0 then
      raise exception 'changed since' using errcode = 'FT070';
    end if;
  end loop;
  delete from athletes where id = any(v_ids);
  perform private.log_admin_change('edit_athlete', null,
    jsonb_build_object('action', 'undo_import_meeting', 'meeting', v.payload -> 'meeting',
                       'name', v.payload -> 'name'),
    null, null, false);
end $$;
revoke execute on function private.undo_meeting_import(admin_actions) from public, anon, authenticated;

create or replace function admin_undo_action(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v admin_actions;
  v_key text;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select * into v from admin_actions where id = p_id;
  if not found then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  if not v.reversible or v.before is null or v.after is null then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  if exists (select 1 from admin_actions where undoes = p_id) then
    raise exception 'already undone' using errcode = 'FT069';
  end if;
  select k into v_key from jsonb_object_keys(v.before) k limit 1;
  perform set_config('ftp.undoes', p_id::text, true);
  case v.action
    when 'set_rule' then
      if (select value from scoring_rules where key = v_key)
         is distinct from (v.after ->> v_key)::numeric then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform admin_set_scoring_rule(v_key, (v.before ->> v_key)::numeric);
    when 'set_joker' then
      if (select active from jokers where game = v.payload ->> 'game' and kind = v_key)
         is distinct from (v.after ->> v_key)::boolean then
        raise exception 'changed since' using errcode = 'FT070';
      end if;
      perform set_joker_active(v.payload ->> 'game', v_key, (v.before ->> v_key)::boolean);
    when 'moderate_club' then
      perform private.undo_club_line(v);
    when 'edit_athlete' then
      perform private.undo_meeting_import(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;

-- Undoes the last import of a meeting that created athletes and that nobody undid: what the
-- « Annuler » of the meeting page calls (the page knows the meeting, not the line).
create function admin_undo_meeting_import(p_meeting uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select a.id into v_line from admin_actions a
  where a.action = 'edit_athlete' and a.reversible and a.payload ->> 'action' = 'import_meeting'
    and a.payload ->> 'meeting' = p_meeting::text
    and not exists (select 1 from admin_actions u where u.undoes = a.id)
  order by a.at desc limit 1;
  if v_line is null then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  perform admin_undo_action(v_line);
end $$;
revoke execute on function admin_undo_meeting_import(uuid) from public, anon;
grant execute on function admin_undo_meeting_import(uuid) to authenticated;
