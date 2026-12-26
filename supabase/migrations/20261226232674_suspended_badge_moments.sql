-- #2674: a suspended player writes nothing to the others, badge moments included. The app calls
-- publish_my_badge_moments by itself once the celebration is seen, so it publishes nothing and
-- returns 0 rather than refuse with FT014. No refuse_suspended trigger on league_moments: leaving
-- a league stays open to a suspended player, and private.mark_league_departure writes there too.
create or replace function publish_my_badge_moments(p_moments jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_user  uuid := auth.uid();
  v_count int;
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if private.is_suspended(v_user) then
    return 0;
  end if;
  with won as (
    select x.key, x.badge, x.level
    from jsonb_to_recordset(p_moments) as x(key text, badge text, level text)
    join user_badges ub on ub.user_id = v_user and ub.badge_code = x.badge
    where x.key = 'badge:' || v_user || ':' || x.badge || ':' || x.level
      and array_position(array['bronze', 'silver', 'gold'], ub.level)
          >= array_position(array['bronze', 'silver', 'gold'], x.level)
  ),
  predictions as (
    insert into league_moments (league_id, key, kind, user_id, data)
    select lm.league_id, w.key, 'badge', v_user,
           jsonb_build_object('badge', w.badge, 'level', w.level)
    from won w cross join league_members lm
    where lm.user_id = v_user
    on conflict (league_id, key) do nothing
    returning 1
  ),
  manager as (
    insert into manager_moments (league_id, key, kind, user_id, data)
    select mm.league_id, w.key, 'badge', v_user,
           jsonb_build_object('badge', w.badge, 'level', w.level)
    from won w cross join manager_members mm
    where mm.user_id = v_user
    on conflict (league_id, key) do nothing
    returning 1
  )
  select (select count(*) from predictions) + (select count(*) from manager) into v_count;
  return v_count;
end $$;
revoke execute on function publish_my_badge_moments(jsonb) from public, anon;
grant execute on function publish_my_badge_moments(jsonb) to authenticated;
