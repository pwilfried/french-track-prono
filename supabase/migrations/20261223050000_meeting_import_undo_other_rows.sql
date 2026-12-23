-- #2182: the undo of a meeting import removed the athletes it created even when another meeting
-- had linked them since (its entries, its PB and SB proposals, the name variants kept since): the
-- cascade silently removed those rows. Only the import's own rows may now go with the athletes:
-- the entries and proposals of its meeting, the variants written in its transaction (same now()).
-- Any other row stops the undo with FT070 (changed since).

create or replace function private.undo_meeting_import(v admin_actions) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_ids uuid[];
  v_meeting uuid;
  fk record;
  v_used bigint;
begin
  if v.payload ->> 'action' is distinct from 'import_meeting' then
    raise exception 'not reversible' using errcode = 'FT068';
  end if;
  v_meeting := (v.payload ->> 'meeting')::uuid;
  select coalesce(array_agg((j #>> '{}')::uuid), '{}') into v_ids
  from jsonb_array_elements(v.payload -> 'athletes') j;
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
  if exists (select 1 from race_history_entries
             where athlete_id = any(v_ids) and meeting_id is distinct from v_meeting)
     or exists (select 1 from athlete_record_proposals
                where athlete_id = any(v_ids) and meeting_id is distinct from v_meeting)
     or exists (select 1 from athlete_name_variants
                where athlete_id = any(v_ids) and created_at is distinct from v.at) then
    raise exception 'changed since' using errcode = 'FT070';
  end if;
  delete from athletes where id = any(v_ids);
  perform private.log_admin_change('edit_athlete', null,
    jsonb_build_object('action', 'undo_import_meeting', 'meeting', v.payload -> 'meeting',
                       'name', v.payload -> 'name'),
    null, null, false);
end $$;
revoke execute on function private.undo_meeting_import(admin_actions) from public, anon, authenticated;
