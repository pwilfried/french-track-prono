-- #2520: the suggested Manager prices skip an athlete who never ran a Diamond League, a championship
-- or a Tour Gold: they would earn almost nothing in a season league, and a price puts them in the
-- catalogue and in the athlete list. A French championship (france_elite) or another meeting
-- (other) is not enough. The admin still prices them by hand (admin_set_athlete_price).

-- The athletes with at least one race of these levels, in any season up to the current one: the
-- meetings of the past, the published competitions of the game they are entered in, and the
-- admin's correction of a count (never below zero). Unlike the participation, a competition of the
-- game still counts once its season is over: an athlete eligible once stays so.
create function private.manager_price_eligible_athletes()
returns setof uuid
language sql stable security definer set search_path = public as $$
  with counted as (
    select e.athlete_id as athlete, season_of(m.held_on) as yr, m.race_level as lvl,
           count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    group by 1, 2, 3
    union all
    select ca.athlete_id, season_of(c.ends_on), c.race_level, count(*)::int
    from competition_athletes ca
    join competitions c on c.id = ca.competition_id
    where not c.is_draft and season_of(c.ends_on) <= season_of(private.paris_today())
    group by 1, 2, 3
    union all
    select j.athlete_id, j.season, j.race_level, j.delta from athlete_race_adjustments j
  ), ran as (
    select athlete from counted
    where lvl in ('diamond_league', 'championship', 'tour_gold')
    group by athlete, yr, lvl having sum(n) > 0
  )
  select distinct athlete from ran
$$;
revoke execute on function private.manager_price_eligible_athletes() from public, anon, authenticated;

-- The same list for the back-office screen of the Manager prices, admins of the app only.
create function admin_manager_price_eligible_athletes()
returns table (athlete_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the eligible athletes' using errcode = '42501';
  end if;
  return query select e from private.manager_price_eligible_athletes() e order by e;
end $$;
revoke execute on function admin_manager_price_eligible_athletes() from public, anon;
grant execute on function admin_manager_price_eligible_athletes() to authenticated;

-- Same as 20261219090000, for the eligible athletes only.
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
    where (x ->> 'athlete')::uuid in (select private.manager_price_eligible_athletes())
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

-- Same as 20261220210000, for the eligible athletes only.
create or replace function admin_apply_proposed_prices(p_prices jsonb)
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
    where (x ->> 'athlete')::uuid in (select private.manager_price_eligible_athletes())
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
