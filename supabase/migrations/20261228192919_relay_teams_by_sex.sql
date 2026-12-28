-- #2919: the men's, women's and mixed relay teams of a country share its name. A new team is a
-- duplicate only of a team of the same sex (same country or same name); every other pair (two
-- athletes, an athlete and a team) is still compared by name, as before.

-- As in 20261225070000_national_selection.sql, but an item may say « team »: the row is created
-- as a team at once, so the next items of the batch are compared with it as such.
CREATE OR REPLACE FUNCTION public.admin_create_athletes(p_athletes jsonb, p_source text DEFAULT 'meeting_import'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  v_team boolean;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100
     or p_source is null or p_source not in ('meeting_import', 'start_list', 'program_pdf',
                                               'national_selection') then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g');
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    v_team := coalesce((item ->> 'team')::boolean, false);
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120 or v_key = ''
       or v_name ~ '[<>[:cntrl:]]' or v_country !~ '^[A-Z]{3}$'
       or v_gender is null or v_gender not in ('F', 'M', 'X')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      cross join lateral (
        select regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g') = v_key as same_name
      ) n
      where case when v_team and a.kind = 'team'
        then a.gender = v_gender and (n.same_name or a.country_code = v_country)
        else n.same_name and (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
      end
    ) then
      raise exception 'athlete already in the catalogue' using errcode = '23505';
    end if;
    candidate := base;
    n := 1;
    while exists (select 1 from athletes where slug = candidate) loop
      n := n + 1;
      candidate := base || '-' || n;
    end loop;
    insert into athletes (slug, name, country_code, gender, birth_date, kind)
    values (candidate, v_name, v_country, v_gender, v_birth,
            case when v_team then 'team' else 'athlete' end::athlete_kind)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'index', (item ->> 'index')::int, 'athlete', new_id, 'slug', candidate));
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', p_source));
  return made;
end $function$;
revoke execute on function admin_create_athletes(jsonb, text) from public, anon;
grant execute on function admin_create_athletes(jsonb, text) to authenticated;

-- As in 20261224180000_admin_import_program.sql, but admin_create_athletes makes the teams.
CREATE OR REPLACE FUNCTION public.admin_import_program(p_competition text, p_events jsonb, p_athletes jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    made := admin_create_athletes(v_athletes, 'program_pdf');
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
end $function$;
revoke execute on function admin_import_program(text, jsonb, jsonb) from public, anon;
grant execute on function admin_import_program(text, jsonb, jsonb) to authenticated;
