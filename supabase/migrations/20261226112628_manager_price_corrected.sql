-- #2628: the athletes with a suggested Manager price are those the athlete page shows with a big
-- race, as the admin corrected it. The page counts the competitions of the game for the current
-- season only (a past one is imported as a meeting), the prices count them for every past season:
-- a race known both ways stayed after the admin set the count to zero.

-- 1. What the admin saw when they typed the count: a correction is the difference with it. True:
-- the competitions of the game were part of it (that season was not over). False: they were not,
-- so the correction speaks for them too. A zero typed when the page already showed zero is kept
-- (delta 0) when a competition of the game would count otherwise.
alter table athlete_race_adjustments
  add column with_game boolean not null default true,
  drop constraint athlete_race_adjustments_delta_check,
  add constraint athlete_race_adjustments_delta_check
    check (delta between -30 and 30 and (delta <> 0 or not with_game));
-- The corrections exist since 18 Dec. 2026: no season ended in between.
update athlete_race_adjustments set with_game = false
where season < season_of(private.paris_today());

-- 2. Same as 20261218190000, and keeps what the page counted.
create or replace function admin_set_athlete_race_count(p_athlete uuid, p_season int, p_level text,
                                                        p_count int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_counted int;
  v_delta int;
  v_with_game boolean := p_season >= season_of(private.paris_today());
begin
  if not is_admin() then
    raise exception 'only an admin corrects a count' using errcode = '42501';
  end if;
  if p_count is null or p_count not between 0 and 30 or p_season is null
     or p_season not between 2000 and 2100 or p_level is null
     or p_level not in ('diamond_league', 'championship', 'france_elite', 'tour_gold') then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  if not exists (select 1 from athletes where id = p_athlete) then
    raise exception 'unknown athlete' using errcode = 'P0002';
  end if;
  select coalesce(sum(c.history + c.game), 0) into v_counted
  from athlete_race_counts(p_athlete) c where c.season = p_season and c.race_level = p_level;
  v_delta := p_count - v_counted;
  if v_delta not between -30 and 30 then
    raise exception 'invalid count' using errcode = '22023';
  end if;
  delete from athlete_race_adjustments
  where athlete_id = p_athlete and season = p_season and race_level = p_level;
  if v_delta <> 0 or (p_count = 0 and not v_with_game and exists (
       select 1 from competition_athletes ca
       join competitions c on c.id = ca.competition_id
       where ca.athlete_id = p_athlete and not c.is_draft and c.race_level = p_level
         and season_of(c.ends_on) = p_season)) then
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta, with_game)
    values (p_athlete, p_season, p_level, v_delta, v_with_game);
  end if;
  perform private.log_admin_action('set_race_history', null,
    jsonb_build_object('athlete', p_athlete, 'season', p_season, 'race_level', p_level,
                       'count', p_count, 'adjustment', v_delta));
end $$;
revoke execute on function admin_set_athlete_race_count(uuid, int, text, int) from public, anon;
grant execute on function admin_set_athlete_race_count(uuid, int, text, int) to authenticated;

-- 3. Same as 20261226082520, except: a competition of the game does not count when the admin
-- corrected that season and level without it, and no season to come counts.
create or replace function private.manager_price_eligible_athletes()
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
    where not c.is_draft
      and not exists (select 1 from athlete_race_adjustments j
                      where j.athlete_id = ca.athlete_id and j.season = season_of(c.ends_on)
                        and j.race_level = c.race_level and not j.with_game)
    group by 1, 2, 3
    union all
    select j.athlete_id, j.season, j.race_level, j.delta from athlete_race_adjustments j
  ), ran as (
    select athlete from counted
    where lvl in ('diamond_league', 'championship', 'tour_gold')
      and yr <= season_of(private.paris_today())
    group by athlete, yr, lvl having sum(n) > 0
  )
  select distinct athlete from ran
$$;
revoke execute on function private.manager_price_eligible_athletes() from public, anon, authenticated;

-- 4. Same as 20261225070000_national_selection.sql: a correction moves with what it counted.
create or replace function admin_merge_athlete(p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_prices jsonb;
  v_picks jsonb;
  v_slug text;
begin
  if not is_admin() then
    raise exception 'only an admin can merge athletes' using errcode = '42501';
  end if;
  if p_from is distinct from p_into and exists (select 1 from athletes where id = p_into) then
    insert into race_history_entries (meeting_id, athlete_id, event)
    select meeting_id, p_into, event from race_history_entries where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta, with_game)
    select p_into, season, race_level, delta, with_game from athlete_race_adjustments
    where athlete_id = p_from
    on conflict do nothing;
    insert into athlete_record_proposals (athlete_id, discipline, kind, mark, meeting_id)
    select p_into, discipline, kind, mark, meeting_id from athlete_record_proposals
    where athlete_id = p_from
    on conflict do nothing;
    insert into national_team_picks (competition_id, user_id, athlete_id, picked_at)
    select competition_id, user_id, p_into, picked_at from national_team_picks
    where athlete_id = p_from
    on conflict do nothing;
    delete from national_team_picks where athlete_id = p_from;
    insert into national_team_selected (competition_id, athlete_id, rare, points)
    select competition_id, p_into, rare, points from national_team_selected
    where athlete_id = p_from
    on conflict do nothing;
    delete from national_team_selected where athlete_id = p_from;
    update national_team_selections set absent_id = p_into where absent_id = p_from;
    update national_team_selections s set absent_id = null, absent_percent = null
    where s.absent_id = p_into
      and exists (select 1 from national_team_selected d
                  where d.competition_id = s.competition_id and d.athlete_id = p_into);
  end if;

  select coalesce(jsonb_agg(to_jsonb(p)), '[]') into v_prices
  from express_prices p where p.athlete_id = p_from and p_from is distinct from p_into;
  select coalesce(jsonb_agg(to_jsonb(p)), '[]') into v_picks
  from express_picks p where p.athlete_id = p_from and p_from is distinct from p_into;
  alter table express_prices disable trigger trg_freeze_express_prices;
  -- Their picks go with them, and come back below.
  delete from express_prices where athlete_id = p_from and p_from is distinct from p_into;

  v_slug := private.merge_athlete(p_from, p_into);

  insert into express_prices (evening_id, event_id, athlete_id, price)
  select (p ->> 'evening_id')::uuid, (p ->> 'event_id')::uuid, p_into, (p ->> 'price')::int
  from jsonb_array_elements(v_prices) p;
  insert into express_picks (evening_id, user_id, event_id, athlete_id)
  select (p ->> 'evening_id')::uuid, (p ->> 'user_id')::uuid, (p ->> 'event_id')::uuid, p_into
  from jsonb_array_elements(v_picks) p;
  alter table express_prices enable trigger trg_freeze_express_prices;
  return v_slug;
end $$;
revoke execute on function admin_merge_athlete(uuid, uuid) from public, anon;
grant execute on function admin_merge_athlete(uuid, uuid) to authenticated;
