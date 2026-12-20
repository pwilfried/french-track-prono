-- Back-office athletes (#1318): "Prendre les n disciplines déduites". An athlete without any
-- discipline gets the ones their race history shows: an event counts only when it is a
-- discipline name to the letter, the case aside (no fuzzy or partial match). The machine
-- proposes, the admin validates in one tap, "Annuler" takes the batch back. Admin (second factor:
-- is_admin() needs aal2) only; at most 200 athletes per action; one action at a time.

-- The race history events of athletes without a discipline that look like a discipline name.
-- The pure rule (src/domain/athlete-discipline-deduction.ts) decides; this only narrows the read.
create function admin_discipline_evidence(p_limit int)
returns table (athlete_id uuid, event text, races int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin can read the race history' using errcode = '42501';
  end if;
  return query
    with wanted as (
      select a.id from athletes a
      where a.kind = 'athlete'
        and not exists (select 1 from athlete_disciplines d where d.athlete_id = a.id)
        and exists (
          select 1 from race_history_entries e join disciplines d on lower(d.name) = lower(e.event)
          where e.athlete_id = a.id)
      order by a.id
      limit least(greatest(p_limit, 1), 200)
    )
    select e.athlete_id, e.event, count(*)::int
    from race_history_entries e join wanted w on w.id = e.athlete_id
    join disciplines d on lower(d.name) = lower(e.event)
    group by e.athlete_id, e.event;
end $$;
revoke execute on function admin_discipline_evidence(int) from public, anon;
grant execute on function admin_discipline_evidence(int) to authenticated;

-- Adds the proposed disciplines: [{athlete_id, discipline, is_primary}]. Whatever the caller sends,
-- a discipline is written only to an athlete who has none, when it exists and the race history
-- shows it by its exact name. Returns the batch (null when nothing was written) and how many
-- athletes were touched.
create function admin_apply_deduced_disciplines(p_items jsonb)
returns table (batch uuid, applied int)
language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid := gen_random_uuid();
  v_written jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin can set disciplines' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 2000
     or (select count(distinct i ->> 'athlete_id') from jsonb_array_elements(p_items) i) > 200 then
    raise exception 'too many athletes for one action' using errcode = '54000';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_deduced_disciplines')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  with wanted as (
    select (i ->> 'athlete_id')::uuid as a, i ->> 'discipline' as d,
           coalesce((i ->> 'is_primary')::boolean, false) as p
    from jsonb_array_elements(p_items) i
  ), valid as (
    select distinct on (w.a, d.name) w.a, d.name, w.p
    from wanted w
    join disciplines d on d.name = w.d
    join athletes t on t.id = w.a and t.kind = 'athlete'
    where not exists (select 1 from athlete_disciplines x where x.athlete_id = w.a)
      and exists (
        select 1 from race_history_entries e
        where e.athlete_id = w.a and lower(e.event) = lower(d.name))
    order by w.a, d.name
  ), ranked as (
    select v.*, row_number() over (partition by v.a order by v.p desc, v.name) as rn from valid v
  ), added as (
    insert into athlete_disciplines (athlete_id, discipline, is_primary)
    select r.a, r.name, r.rn = 1 from ranked r
    returning athlete_id, discipline
  )
  select jsonb_agg(jsonb_build_array(athlete_id, discipline)) into v_written from added;
  if v_written is null then
    return query select null::uuid, 0;
    return;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('batch', v_batch, 'deduced_disciplines', v_written));
  return query select v_batch, (select count(distinct e ->> 0)::int from jsonb_array_elements(v_written) e);
end $$;
revoke execute on function admin_apply_deduced_disciplines(jsonb) from public, anon;
grant execute on function admin_apply_deduced_disciplines(jsonb) to authenticated;

-- "Annuler": removes what a batch added, once, unless an entry now uses the discipline.
create function admin_undo_deduced_disciplines(p_batch uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_pairs jsonb;
  v_removed int;
begin
  if not is_admin() then
    raise exception 'only an admin can set disciplines' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_deduced_disciplines')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  select payload -> 'deduced_disciplines' into v_pairs from admin_actions
  where action = 'edit_athlete' and payload ->> 'batch' = p_batch::text;
  if v_pairs is null
     or exists (select 1 from admin_actions where action = 'edit_athlete'
                and payload ->> 'undone_batch' = p_batch::text) then
    return 0;
  end if;
  with gone as (
    delete from athlete_disciplines d
    using jsonb_array_elements(v_pairs) p
    where d.athlete_id = (p ->> 0)::uuid and d.discipline = p ->> 1
      and not exists (
        select 1 from entries en join events ev on ev.id = en.event_id
        where en.athlete_id = d.athlete_id and ev.discipline = d.discipline)
    returning d.athlete_id
  )
  select count(distinct athlete_id)::int into v_removed from gone;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('undone_batch', p_batch, 'athletes', v_removed));
  return v_removed;
end $$;
revoke execute on function admin_undo_deduced_disciplines(uuid) from public, anon;
grant execute on function admin_undo_deduced_disciplines(uuid) to authenticated;
