-- Back-office athletes (#2009): "Relier les n liens sûrs". An athlete to review is linked at once
-- when the machine has one candidate only, whose name, country and sport (athletics: the script
-- keeps only athletics candidates) agree with ours. The rule is checked again here, whatever the
-- caller sends: the athlete is still to review, the candidate is the single one saved for them,
-- the country is the same, the name is the same once accents, case and punctuation are dropped,
-- and no other athlete holds the item. The admin validates in one tap, "Annuler" takes the batch
-- back. Admin (second factor: is_admin() needs aal2) only; at most 200 athletes per action; one
-- action at a time.

-- A name without accents, case nor punctuation, words separated by one space.
create function private.wikidata_name_key(p_name text) returns text
language sql immutable set search_path = public as $$
  select trim(regexp_replace(lower(extensions.unaccent(coalesce(p_name, ''))), '[^a-z0-9]+', ' ', 'g'))
$$;
revoke execute on function private.wikidata_name_key(text) from public, anon, authenticated;

-- Links the sure candidates: [{athlete_id, wikidata_id}]. Returns the batch (null when nothing was
-- written) and how many athletes were linked.
create function admin_link_safe_wikidata(p_items jsonb)
returns table (batch uuid, applied int)
language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid := gen_random_uuid();
  v_written jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin can link athletes' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then
    raise exception 'too many athletes for one action' using errcode = '54000';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_safe_wikidata_links')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  with wanted as (
    select distinct on ((i ->> 'athlete_id')::uuid)
           (i ->> 'athlete_id')::uuid as a, i ->> 'wikidata_id' as q
    from jsonb_array_elements(p_items) i
    order by (i ->> 'athlete_id')::uuid
  ), sure as (
    select w.a, w.q
    from wanted w
    join athletes t on t.id = w.a and t.kind = 'athlete' and t.wikidata_status = 'to_review'
    join athlete_wikidata_candidates c on c.athlete_id = w.a and c.wikidata_id = w.q
    where (select count(*) from athlete_wikidata_candidates x where x.athlete_id = w.a) = 1
      and trim(c.country_code) = trim(t.country_code)
      and private.wikidata_name_key(c.label) <> ''
      and private.wikidata_name_key(c.label) = private.wikidata_name_key(t.name)
      and not exists (select 1 from athletes o where o.wikidata_id = w.q)
    -- Two athletes sent with the same item: neither is sure.
      and (select count(*) from wanted y where y.q = w.q) = 1
  ), linked as (
    update athletes t set wikidata_id = s.q, wikidata_status = 'linked'
    from sure s where t.id = s.a
    returning t.id, t.wikidata_id
  ), cleaned as (
    delete from athlete_wikidata_candidates c using linked l where c.athlete_id = l.id
    returning c.athlete_id
  )
  select jsonb_agg(jsonb_build_array(l.id, l.wikidata_id)) into v_written from linked l;
  if v_written is null then
    return query select null::uuid, 0;
    return;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('batch', v_batch, 'safe_wikidata_links', v_written));
  return query select v_batch, jsonb_array_length(v_written);
end $$;
revoke execute on function admin_link_safe_wikidata(jsonb) from public, anon;
grant execute on function admin_link_safe_wikidata(jsonb) to authenticated;

-- "Annuler": unlinks what a batch linked, once, when the athlete still holds that item. The
-- athlete is searched again at the next run, as after the admin's own unlink.
create function admin_undo_safe_wikidata_links(p_batch uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_pairs jsonb;
  v_count int := 0;
  v_pair jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin can link athletes' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_safe_wikidata_links')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  select payload -> 'safe_wikidata_links' into v_pairs from admin_actions
  where action = 'edit_athlete' and payload ->> 'batch' = p_batch::text;
  if v_pairs is null
     or exists (select 1 from admin_actions where action = 'edit_athlete'
                and payload ->> 'undone_batch' = p_batch::text) then
    return 0;
  end if;
  for v_pair in select * from jsonb_array_elements(v_pairs) loop
    if exists (select 1 from athletes where id = (v_pair ->> 0)::uuid
               and wikidata_id = v_pair ->> 1 and wikidata_status = 'linked') then
      perform private.forget_wikidata((v_pair ->> 0)::uuid, 'unknown');
      v_count := v_count + 1;
    end if;
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('undone_batch', p_batch, 'athletes', v_count));
  return v_count;
end $$;
revoke execute on function admin_undo_safe_wikidata_links(uuid) from public, anon;
grant execute on function admin_undo_safe_wikidata_links(uuid) to authenticated;
