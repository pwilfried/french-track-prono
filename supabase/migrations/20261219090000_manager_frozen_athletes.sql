-- The back-office screen of the Manager prices (#1265) shows which athletes keep their price: those
-- bought in a Manager league still running (a league runs while one of its competitions is not
-- over, or while it has none yet). One rule, read by the screen and by the bulk apply.
create function private.frozen_manager_athletes()
returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct w.athlete_id
  from manager_awards w
  join manager_leagues l on l.id = w.league_id
  where cardinality(l.competition_ids) = 0
     or exists (select 1 from competitions c
                where c.id = any (l.competition_ids) and c.ends_on >= private.paris_today());
$$;
revoke execute on function private.frozen_manager_athletes() from public, anon, authenticated;

-- The athletes bought in a league still running, for the admins of the app only.
create function admin_frozen_manager_athletes()
returns table (athlete_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the frozen athletes' using errcode = '42501';
  end if;
  return query select f from private.frozen_manager_athletes() f;
end $$;
revoke execute on function admin_frozen_manager_athletes() from public, anon;
grant execute on function admin_frozen_manager_athletes() to authenticated;

-- Same as 20261219080000, the frozen athletes now read from the shared rule.
create or replace function admin_apply_manager_prices(p_prices jsonb)
returns table (updated int, frozen int)
language plpgsql security definer set search_path = public as $$
declare
  v_applied jsonb;
  v_frozen int;
begin
  if not is_admin() then
    raise exception 'only an admin applies the prices' using errcode = '42501';
  end if;
  if jsonb_typeof(p_prices) is distinct from 'array'
     or jsonb_array_length(p_prices) > 20000
     or exists (select 1 from jsonb_array_elements(p_prices) x
                where jsonb_typeof(x) <> 'object'
                   or jsonb_typeof(x -> 'athlete') is distinct from 'string'
                   or jsonb_typeof(x -> 'price') is distinct from 'number'
                   or (x ->> 'price')::numeric not between 1 and 10000
                   or (x ->> 'price')::numeric <> trunc((x ->> 'price')::numeric)) then
    raise exception 'invalid prices' using errcode = '22023';
  end if;

  with wanted as (
    select distinct on ((x ->> 'athlete')::uuid)
           (x ->> 'athlete')::uuid as athlete, (x ->> 'price')::int as price
    from jsonb_array_elements(p_prices) x
  ), kept as (
    select f as athlete from private.frozen_manager_athletes() f
  ), changed as (
    update athletes a set manager_price = w.price
    from wanted w
    where a.id = w.athlete and a.manager_price is distinct from w.price
      and not exists (select 1 from kept k where k.athlete = w.athlete)
    returning a.id, a.manager_price
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('athlete', id, 'price', manager_price)),
                          '[]'::jsonb) from changed),
         (select count(*)::int from wanted w
          join kept k on k.athlete = w.athlete
          join athletes a on a.id = w.athlete
          where a.manager_price is distinct from w.price)
  into v_applied, v_frozen;

  perform private.log_admin_action('apply_manager_prices', null, v_applied);
  return query select jsonb_array_length(v_applied), v_frozen;
end $$;
revoke execute on function admin_apply_manager_prices(jsonb) from public, anon;
grant execute on function admin_apply_manager_prices(jsonb) to authenticated;
