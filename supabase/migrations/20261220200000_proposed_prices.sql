-- Back-office athletes (#2010, #1318): "Appliquer les n prix proposés". The machine proposes a
-- price (computed in the app from the marks), the admin validates in one tap, "Annuler" takes the
-- batch back. Whatever the caller sends, a price is written only to an athlete who has none (never
-- an overwrite), as a whole number of credits. Admin (second factor: is_admin() needs aal2) only;
-- at most 200 athletes per action; one action at a time.

-- Adds the proposed prices: [{athlete, price}]. Returns the batch (null when nothing was written)
-- and how many athletes were priced.
create function admin_apply_proposed_prices(p_prices jsonb)
returns table (batch uuid, applied int)
language plpgsql security definer set search_path = public as $$
declare
  v_batch uuid := gen_random_uuid();
  v_written jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin can set prices' using errcode = '42501';
  end if;
  if jsonb_typeof(p_prices) is distinct from 'array' or jsonb_array_length(p_prices) > 200 then
    raise exception 'too many athletes for one action' using errcode = '54000';
  end if;
  if exists (select 1 from jsonb_array_elements(p_prices) x
             where jsonb_typeof(x) <> 'object'
                or jsonb_typeof(x -> 'athlete') is distinct from 'string'
                or jsonb_typeof(x -> 'price') is distinct from 'number'
                or (x ->> 'price')::numeric not between 1 and 10000
                or (x ->> 'price')::numeric <> trunc((x ->> 'price')::numeric)) then
    raise exception 'invalid prices' using errcode = '22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_proposed_prices')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  with wanted as (
    select distinct on ((x ->> 'athlete')::uuid)
           (x ->> 'athlete')::uuid as athlete, (x ->> 'price')::int as price
    from jsonb_array_elements(p_prices) x
    order by (x ->> 'athlete')::uuid
  ), priced as (
    update athletes a set manager_price = w.price
    from wanted w
    where a.id = w.athlete and a.kind = 'athlete' and a.manager_price is null
    returning a.id, a.manager_price
  )
  select jsonb_agg(jsonb_build_array(id, manager_price)) into v_written from priced;
  if v_written is null then
    return query select null::uuid, 0;
    return;
  end if;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('batch', v_batch, 'proposed_prices', v_written));
  return query select v_batch, jsonb_array_length(v_written);
end $$;
revoke execute on function admin_apply_proposed_prices(jsonb) from public, anon;
grant execute on function admin_apply_proposed_prices(jsonb) to authenticated;

-- "Annuler": removes the prices a batch gave, once, unless the admin changed the price since.
create function admin_undo_proposed_prices(p_batch uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_pairs jsonb;
  v_removed int;
begin
  if not is_admin() then
    raise exception 'only an admin can set prices' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('athlete_proposed_prices')) then
    raise exception 'another action is running' using errcode = '55P03';
  end if;
  select payload -> 'proposed_prices' into v_pairs from admin_actions
  where action = 'edit_athlete' and payload ->> 'batch' = p_batch::text;
  if v_pairs is null
     or exists (select 1 from admin_actions where action = 'edit_athlete'
                and payload ->> 'undone_price_batch' = p_batch::text) then
    return 0;
  end if;
  with gone as (
    update athletes a set manager_price = null
    from jsonb_array_elements(v_pairs) p
    where a.id = (p ->> 0)::uuid and a.manager_price = (p ->> 1)::int
      and not exists (select 1 from private.frozen_manager_athletes() f where f = a.id)
    returning a.id
  )
  select count(*)::int into v_removed from gone;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('undone_price_batch', p_batch, 'athletes', v_removed));
  return v_removed;
end $$;
revoke execute on function admin_undo_proposed_prices(uuid) from public, anon;
grant execute on function admin_undo_proposed_prices(uuid) to authenticated;
