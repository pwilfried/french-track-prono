-- #2057: the program of a competition created from its start list PDF, in one transaction.
--
-- admin_import_program creates the new finals, enters their athletes, creates the missing athletes
-- (through admin_create_athletes: bounded names, duplicates refused) and, for a new version of the
-- PDF, adds the newcomers to the finals already created, takes a changed time when the admin said
-- so and removes an absent only when asked and nobody predicted them. A locked final never
-- changes. Nothing of the preview is trusted: the server checks it all again, and one refusal
-- leaves nothing. One reversible line in the Historique (edit_competition, action import_program)
-- names what the import wrote; « Tout annuler » (admin_undo_program_import, or « Annuler » in the
-- Historique) removes it while nobody predicted, and deletes only the athletes it created that
-- nothing else uses. Error codes: 42501 not an admin, FT004 unknown competition, 22023 invalid,
-- 23505 duplicate, 23503 an absent named in a podium; undo as admin_undo_action (FT068, FT069,
-- FT070 changed since: someone predicted).

-- admin_create_athletes (20261223060000) also takes the source « program_pdf ».
create or replace function admin_create_athletes(p_athletes jsonb, p_source text default 'meeting_import')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  base text;
  candidate text;
  n int;
  new_id uuid;
  made jsonb := '[]'::jsonb;
  v_name text;
  v_key text;
  v_country text;
  v_gender text;
  v_birth date;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100
     or p_source is null or p_source not in ('meeting_import', 'start_list', 'program_pdf') then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g');
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120 or v_key = ''
       or v_name ~ '[<>[:cntrl:]]' or v_country !~ '^[A-Z]{3}$'
       or v_gender is null or v_gender not in ('F', 'M', 'X')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      where regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g') = v_key
        and (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
    ) then
      raise exception 'athlete already in the catalogue' using errcode = '23505';
    end if;
    candidate := base;
    n := 1;
    while exists (select 1 from athletes where slug = candidate) loop
      n := n + 1;
      candidate := base || '-' || n;
    end loop;
    insert into athletes (slug, name, country_code, gender, birth_date)
    values (candidate, v_name, v_country, v_gender, v_birth)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'index', (item ->> 'index')::int, 'athlete', new_id, 'slug', candidate));
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', p_source));
  return made;
end $$;

revoke execute on function admin_create_athletes(jsonb, text) from public, anon;
grant execute on function admin_create_athletes(jsonb, text) to authenticated;

-- The finals of a competition and their entrants, with the number of podiums of players that name
-- each one: what a new version of the PDF is compared with. Admins only (counts, no names).
create function admin_program_finals(p_competition text)
returns table (slug text, discipline text, gender text, starts_at timestamptz, locked boolean,
               athlete_id uuid, name text, country_code text, podiums int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads this' using errcode = '42501';
  end if;
  return query
  select e.slug, e.discipline, e.gender::text, e.starts_at, e.lock_at <= now(),
         a.id, a.name, a.country_code::text,
         (select count(*)::int from predictions p
          where p.event_id = e.id and a.id in (p.p1, p.p2, p.p3))
  from events e
  join competitions c on c.id = e.competition_id
  left join entries en on en.event_id = e.id
  left join athletes a on a.id = en.athlete_id
  where c.slug = p_competition and e.round = 'final'
  order by e.starts_at, e.slug, a.name;
end $$;

revoke execute on function admin_program_finals(text) from public, anon;
grant execute on function admin_program_finals(text) to authenticated;

-- p_events: [{slug (a final already created) or null, new_slug, discipline, gender, starts_at,
-- lock_at, move, entries: [{athlete_id} | {new: index of p_athletes}], remove: [athlete id]}].
-- p_athletes: [{index, name, country, slug, gender, team}], each on at least one line.
create function admin_import_program(p_competition text, p_events jsonb, p_athletes jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_athletes jsonb := coalesce(p_athletes, '[]');
  v_competition uuid;
  made jsonb := '[]';
  ev jsonb;
  en jsonb;
  v_event uuid;
  v_old_start timestamptz;
  v_old_lock timestamptz;
  v_start timestamptz;
  v_lock timestamptz;
  v_athlete uuid;
  v_new boolean;
  v_rows int;
  candidate text;
  n int;
  v_before uuid[];
  v_created uuid[] := '{}';
  v_added jsonb := '[]';
  v_removed jsonb := '[]';
  v_moved jsonb := '[]';
  v_updated int := 0;
  v_entries int := 0;
begin
  if not is_admin() then
    raise exception 'only an admin imports a program' using errcode = '42501';
  end if;
  select id into v_competition from competitions where slug = p_competition;
  if v_competition is null then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  if jsonb_typeof(p_events) is distinct from 'array'
     or jsonb_array_length(p_events) not between 1 and 100
     or jsonb_typeof(v_athletes) <> 'array' then
    raise exception 'invalid program' using errcode = '22023';
  end if;
  for ev in select * from jsonb_array_elements(p_events) loop
    if jsonb_typeof(ev -> 'entries') is distinct from 'array'
       or jsonb_array_length(ev -> 'entries') > 80
       or jsonb_typeof(coalesce(ev -> 'remove', '[]')) <> 'array'
       or coalesce(ev ->> 'gender', '') not in ('F', 'M', 'X')
       or not exists (select 1 from disciplines d where d.name = ev ->> 'discipline')
       or (nullif(ev ->> 'slug', '') is null
           and coalesce(ev ->> 'new_slug', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$') then
      raise exception 'invalid program' using errcode = '22023';
    end if;
  end loop;
  -- Every new athlete is on a line, and every line names a new athlete that exists.
  if exists (select 1 from jsonb_array_elements(v_athletes) a
             where not exists (select 1 from jsonb_array_elements(p_events) e,
                                 jsonb_array_elements(e -> 'entries') x
                               where x ->> 'new' = a ->> 'index'))
     or exists (select 1 from jsonb_array_elements(p_events) e, jsonb_array_elements(e -> 'entries') x
                where x ? 'new' and not exists (select 1 from jsonb_array_elements(v_athletes) a
                                                where a ->> 'index' = x ->> 'new')) then
    raise exception 'invalid program' using errcode = '22023';
  end if;

  v_before := array(select ca.athlete_id from competition_athletes ca
                    where ca.competition_id = v_competition);
  if jsonb_array_length(v_athletes) > 0 then
    made := admin_create_athletes(
      (select jsonb_agg(a - 'team') from jsonb_array_elements(v_athletes) a), 'program_pdf');
    update athletes set kind = 'team'
    where id in (select (m ->> 'athlete')::uuid from jsonb_array_elements(made) m
                 join jsonb_array_elements(v_athletes) a on a ->> 'index' = m ->> 'index'
                 where coalesce((a ->> 'team')::boolean, false));
  end if;

  for ev in select * from jsonb_array_elements(p_events) loop
    v_start := (ev ->> 'starts_at')::timestamptz;
    v_lock := (ev ->> 'lock_at')::timestamptz;
    if v_start is null or v_lock is null or v_lock > v_start then
      raise exception 'invalid program' using errcode = '22023';
    end if;
    v_new := nullif(ev ->> 'slug', '') is null;
    if not v_new then
      select e.id, e.starts_at, e.lock_at into v_event, v_old_start, v_old_lock
      from events e
      where e.competition_id = v_competition and e.slug = ev ->> 'slug' and e.round = 'final'
      for update;
      if v_event is null then
        raise exception 'invalid program' using errcode = '22023';
      end if;
      -- A locked final no longer changes.
      continue when v_old_lock <= now();
      if coalesce((ev ->> 'move')::boolean, false) and v_old_start <> v_start then
        update events set starts_at = v_start, lock_at = v_lock where id = v_event;
        v_moved := v_moved || jsonb_build_array(jsonb_build_object('event', v_event,
          'starts_at', v_old_start, 'lock_at', v_old_lock, 'new_starts_at', v_start));
      end if;
      for v_athlete in select (r #>> '{}')::uuid from jsonb_array_elements(coalesce(ev -> 'remove', '[]')) r loop
        if exists (select 1 from predictions p
                   where p.event_id = v_event and v_athlete in (p.p1, p.p2, p.p3))
           or exists (select 1 from results r where r.event_id = v_event and r.athlete_id = v_athlete) then
          raise exception 'the athlete is named in a podium' using errcode = '23503';
        end if;
        with d as (
          delete from entries x where x.event_id = v_event and x.athlete_id = v_athlete
          returning x.event_id, x.athlete_id, x.season_best
        )
        select v_removed || coalesce(jsonb_agg(jsonb_build_object(
                 'event', d.event_id, 'athlete', d.athlete_id, 'season_best', d.season_best)), '[]')
        into v_removed from d;
      end loop;
      v_updated := v_updated + 1;
    else
      -- Duplicates refused: a final of this discipline is updated, never created twice.
      if exists (select 1 from events e
                 where e.competition_id = v_competition and e.round = 'final'
                   and e.discipline = ev ->> 'discipline' and e.gender = ev ->> 'gender') then
        raise exception 'the final already exists' using errcode = '23505';
      end if;
      candidate := ev ->> 'new_slug';
      n := 1;
      while exists (select 1 from events e where e.slug = candidate) loop
        n := n + 1;
        candidate := (ev ->> 'new_slug') || '-' || n;
      end loop;
      insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
      values (v_competition, candidate, ev ->> 'discipline', ev ->> 'gender', 'final', v_start, v_lock)
      returning id into v_event;
      v_created := v_created || v_event;
    end if;

    for en in select * from jsonb_array_elements(ev -> 'entries') loop
      if en ? 'new' then
        select (m ->> 'athlete')::uuid into v_athlete from jsonb_array_elements(made) m
        where m ->> 'index' = en ->> 'new';
      else
        v_athlete := nullif(en ->> 'athlete_id', '')::uuid;
      end if;
      if v_athlete is null or not exists (select 1 from athletes a where a.id = v_athlete) then
        raise exception 'invalid program' using errcode = '22023';
      end if;
      insert into entries (event_id, athlete_id) values (v_event, v_athlete) on conflict do nothing;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        v_entries := v_entries + 1;
        if not v_new then
          v_added := v_added || jsonb_build_array(jsonb_build_object('event', v_event,
                                                                     'athlete', v_athlete));
        end if;
      end if;
    end loop;
  end loop;

  perform private.log_admin_change('edit_competition', null,
    jsonb_build_object(
      'action', 'import_program',
      'competition', p_competition,
      -- Orders two imports of one transaction (« at » is the transaction's time).
      'written_at', clock_timestamp(),
      'events', to_jsonb(v_created),
      'entries', v_added,
      'removed', v_removed,
      'moved', v_moved,
      'athletes', coalesce((select jsonb_agg(m -> 'athlete') from jsonb_array_elements(made) m), '[]'),
      'entered', to_jsonb(array(select ca.athlete_id from competition_athletes ca
                                where ca.competition_id = v_competition
                                  and ca.athlete_id <> all (v_before)))),
    jsonb_build_object('program_events', 0),
    jsonb_build_object('program_events', cardinality(v_created)), true);
  return jsonb_build_object('created', cardinality(v_created), 'updated', v_updated,
                            'entries', v_entries, 'athletes', jsonb_array_length(made));
end $$;

revoke execute on function admin_import_program(text, jsonb, jsonb) from public, anon;
grant execute on function admin_import_program(text, jsonb, jsonb) to authenticated;

-- The undo of an import line, called by admin_undo_action: only while nobody predicted (or entered
-- a result) on what the import wrote. The athletes it created leave only if nothing else uses them.
create function private.undo_program_import(v admin_actions) returns void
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
  -- A time moved by the import goes back, unless changed since.
  update events e set starts_at = (m ->> 'starts_at')::timestamptz,
                      lock_at = (m ->> 'lock_at')::timestamptz
  from jsonb_array_elements(coalesce(v.payload -> 'moved', '[]')) m
  where e.id = (m ->> 'event')::uuid and e.starts_at = (m ->> 'new_starts_at')::timestamptz;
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

-- As in 20261224160000_podium_flags.sql, with the program imports.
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
    when 'exclude_from_ranking' then
      perform private.undo_ranking_exclusion(v);
    when 'dismiss_podium_flag' then
      perform private.undo_podium_flag_dismissal(v);
    when 'edit_competition' then
      perform private.undo_program_import(v);
    else
      raise exception 'not reversible' using errcode = 'FT068';
  end case;
  perform set_config('ftp.undoes', '', true);
exception when unique_violation then
  raise exception 'already undone' using errcode = 'FT069';
end $$;

-- « Tout annuler » of the competition page: undoes its last program import nobody undid.
create function admin_undo_program_import(p_competition text) returns void
language plpgsql security definer set search_path = public as $$
declare v_line uuid;
begin
  if not is_admin() then
    raise exception 'only an admin undoes an action' using errcode = '42501';
  end if;
  select a.id into v_line from admin_actions a
  where a.action = 'edit_competition' and a.reversible
    and a.payload ->> 'action' = 'import_program' and a.payload ->> 'competition' = p_competition
    and not exists (select 1 from admin_actions u where u.undoes = a.id)
  order by a.at desc, a.payload ->> 'written_at' desc limit 1;
  if v_line is null then
    raise exception 'unknown line' using errcode = 'P0002';
  end if;
  perform admin_undo_action(v_line);
end $$;
revoke execute on function admin_undo_program_import(text) from public, anon;
grant execute on function admin_undo_program_import(text) to authenticated;
