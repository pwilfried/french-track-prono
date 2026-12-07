-- #1293: the « Pouls du jeu » block of the back-office dashboard, computed in the database. The
-- dashboard no longer loads every player (admin_list_players) to count them in the page: one call
-- returns counts, never a row of players, and only to an admin (is_admin(), second factor
-- included).
--   Evening  the last day (Paris time) with an event that started; the prior evening, the day
--            with events before it.
--   Turnout  the players who predicted at least one event of the evening, out of the players
--            active on the 7 days up to the end of that evening (its predictors included).
--   Active   a player with an action in the window: sign-up, prediction made or changed, reaction,
--            or last sign-in (auth keeps only the last one, so the prior week misses the players
--            who signed in again since: no other action of theirs is lost).
--   Week     the last 7 days (up to now included); the prior week, the 7 days before.
-- The same reading of the counts is in src/domain/admin-dashboard.ts (gamePulse).

-- The players with an action in [p_from, p_to).
create function private.active_players(p_from timestamptz, p_to timestamptz)
returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where created_at >= p_from and created_at < p_to
  union
  select u.id from auth.users u join profiles p on p.id = u.id
  where u.last_sign_in_at >= p_from and u.last_sign_in_at < p_to
  union
  select user_id from predictions
  where (created_at >= p_from and created_at < p_to)
     or (updated_at >= p_from and updated_at < p_to)
  union
  select user_id from reactions where created_at >= p_from and created_at < p_to
$$;
revoke execute on function private.active_players(timestamptz, timestamptz)
  from public, anon, authenticated;

-- The turnout of an evening: its predictors, and the players active on the 7 days up to its end.
create function private.evening_turnout(p_day date)
returns table (predictors bigint, players bigint)
language sql stable security definer set search_path = public as $$
  with bounds as (
    select ((p_day + 1)::timestamp at time zone 'Europe/Paris') as ends_at
  ),
  predictors as (
    select distinct r.user_id
    from predictions r
    join events e on e.id = r.event_id
    where p_day is not null and (e.starts_at at time zone 'Europe/Paris')::date = p_day
  )
  select (select count(*) from predictors),
         (select count(*) from (
            select user_id from predictors
            union
            select a from bounds b,
                   private.active_players(b.ends_at - interval '7 days', b.ends_at) a
            where p_day is not null
          ) players)
$$;
revoke execute on function private.evening_turnout(date) from public, anon, authenticated;

create function admin_game_pulse()
returns table (evening_predictors bigint, evening_players bigint,
               prior_predictors bigint, prior_players bigint,
               evening_predictions bigint, evening_finals bigint,
               active_week bigint, active_prior_week bigint,
               new_week bigint, new_prior_week bigint,
               leagues_week bigint, manager_teams bigint, mercatos_open bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  v_evening date;
  v_prior date;
  v_now timestamptz := now();
begin
  if not is_admin() then
    raise exception 'only an admin reads the game pulse' using errcode = '42501';
  end if;
  select max((starts_at at time zone 'Europe/Paris')::date) into v_evening
  from events where starts_at <= v_now;
  select max((starts_at at time zone 'Europe/Paris')::date) into v_prior
  from events where (starts_at at time zone 'Europe/Paris')::date < v_evening;

  return query
  select ev.predictors, ev.players, pr.predictors, pr.players,
         (select count(*) from predictions r join events e on e.id = r.event_id
          where (e.starts_at at time zone 'Europe/Paris')::date = v_evening),
         (select count(*) from events e
          where e.round = 'final' and (e.starts_at at time zone 'Europe/Paris')::date = v_evening),
         (select count(*) from private.active_players(v_now - interval '7 days', 'infinity')),
         (select count(*) from private.active_players(v_now - interval '14 days',
                                                       v_now - interval '7 days')),
         (select count(*) from profiles where created_at >= v_now - interval '7 days'),
         (select count(*) from profiles
          where created_at >= v_now - interval '14 days' and created_at < v_now - interval '7 days'),
         (select count(*) from leagues where created_at >= v_now - interval '7 days'),
         (select count(*) from manager_members),
         (select count(*) from manager_leagues
          where mercato_opened_at <= v_now and mercato_closed_at is null)
  from private.evening_turnout(v_evening) ev, private.evening_turnout(v_prior) pr;
end $$;
revoke execute on function admin_game_pulse() from public, anon;
grant execute on function admin_game_pulse() to authenticated;
