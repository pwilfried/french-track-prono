-- « Ma sélection » (#2098, boards/2098 overviews 1 to 3): a player picks their French team, one
-- athlete at a time, from the opening of a published game (#2342) until its lock.
--
-- - `national_team_picks`: only set_national_team_pick writes it, after checking the opening, the
--   lock, the athlete, the size of the team and the minimum per gender. A player reads their own
--   picks only, before and after the lock.
-- - my_national_team: the rules and the player's own picks; never how many players picked whom.
-- - national_team_athletes: the French athletes to pick from, without their birth date (#1915).
--
-- Error codes: FT118 the game is not open (unknown, draft, before its opening); FT119 it is locked;
-- FT120 not a French athlete of the app; FT121 the team is complete; FT122 the places left are for
-- the other gender.

create table national_team_picks (
  competition_id uuid not null references national_team_games(competition_id) on delete cascade,
  user_id        uuid not null references profiles(id) on delete cascade,
  athlete_id     uuid not null references athletes(id),
  -- The order the player sees them in.
  picked_at      timestamptz not null default clock_timestamp(),
  primary key (competition_id, user_id, athlete_id)
);
create index on national_team_picks (user_id);
create index on national_team_picks (athlete_id);

alter table national_team_picks enable row level security;
create policy read_own on national_team_picks for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on national_team_picks from anon, authenticated;
grant select on national_team_picks to authenticated;

-- The game of a competition once the players see it, before and after its lock: published, opened
-- (midnight, Paris time), in a published competition. No row otherwise.
create function private.open_national_team(p_slug text) returns setof national_team_games
language sql stable security definer set search_path = public as $$
  select g.* from national_team_games g join competitions c on c.id = g.competition_id
  where c.slug = p_slug and not c.is_draft and g.published_at is not null
    and (g.opens_on::timestamp at time zone 'Europe/Paris') <= now()
$$;
revoke execute on function private.open_national_team(text) from public, anon, authenticated;

-- An athlete as the page shows them: their events, the main one first.
create function private.national_team_athlete(p_athlete athletes) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', p_athlete.id, 'name', p_athlete.name, 'gender', p_athlete.gender,
    'disciplines', coalesce((
      select jsonb_agg(jsonb_build_object('name', d.discipline, 'family', k.family)
                       order by d.is_primary desc, d.discipline)
      from athlete_disciplines d left join disciplines k on k.name = d.discipline
      where d.athlete_id = p_athlete.id), '[]'))
$$;
revoke execute on function private.national_team_athlete(athletes)
  from public, anon, authenticated;

-- The game with the player's own picks; null while it is not open.
create function my_national_team(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lock_at', g.lock_at, 'team_size', g.team_size, 'min_per_gender', g.min_per_gender,
    'selection_points', g.selection_points, 'rare_bonus', g.rare_bonus,
    'rare_below_percent', g.rare_below_percent, 'rare_min_players', g.rare_min_players,
    'final_points', g.final_points,
    'picks', coalesce((
      select jsonb_agg(private.national_team_athlete(a) order by p.picked_at, a.id)
      from national_team_picks p join athletes a on a.id = p.athlete_id
      where p.competition_id = g.competition_id and p.user_id = auth.uid()), '[]'))
  from private.open_national_team(p_slug) g
  where auth.uid() is not null
$$;
revoke execute on function my_national_team(text) from public, anon;
grant execute on function my_national_team(text) to authenticated;

-- Every French athlete a player can pick; none while the game is not open.
create function national_team_athletes(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(private.national_team_athlete(a) order by a.name, a.id), '[]')
  from athletes a
  where a.country_code = 'FRA' and a.kind = 'athlete' and a.gender in ('F', 'M')
    and auth.uid() is not null and exists (select 1 from private.open_national_team(p_slug))
$$;
revoke execute on function national_team_athletes(text) from public, anon;
grant execute on function national_team_athletes(text) to authenticated;

-- Picks an athlete, or takes them out. The same call again changes nothing.
create function set_national_team_pick(p_slug text, p_athlete uuid, p_picked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user   uuid := auth.uid();
  v_game   national_team_games;
  v_gender text;
  v_team   int;
  v_same   int;
begin
  if v_user is null then
    raise exception 'sign in to pick' using errcode = '42501';
  end if;
  if private.is_blocked(v_user) then
    raise exception 'account blocked' using errcode = 'FT014';
  end if;
  select * into v_game from private.open_national_team(p_slug);
  if not found then
    raise exception 'this national team game is not open' using errcode = 'FT118';
  end if;
  -- One change at a time for a player: two tabs never go over the size of the team.
  perform pg_advisory_xact_lock(
    hashtextextended('national_team:' || v_game.competition_id || v_user, 0));
  if v_game.lock_at <= clock_timestamp() then
    raise exception 'this national team game is locked' using errcode = 'FT119';
  end if;
  if p_picked is null then
    raise exception 'pick or take out' using errcode = '22023';
  end if;
  if not p_picked then
    delete from national_team_picks
    where competition_id = v_game.competition_id and user_id = v_user and athlete_id = p_athlete;
    return;
  end if;
  if exists (select 1 from national_team_picks
             where competition_id = v_game.competition_id and user_id = v_user
               and athlete_id = p_athlete) then
    return;
  end if;
  select gender into v_gender from athletes
  where id = p_athlete and country_code = 'FRA' and kind = 'athlete' and gender in ('F', 'M');
  if not found then
    raise exception 'not a French athlete of the app' using errcode = 'FT120';
  end if;
  select count(*), count(*) filter (where a.gender = v_gender) into v_team, v_same
  from national_team_picks p join athletes a on a.id = p.athlete_id
  where p.competition_id = v_game.competition_id and p.user_id = v_user;
  if v_team >= v_game.team_size then
    raise exception 'the team is complete' using errcode = 'FT121';
  end if;
  if v_same >= v_game.team_size - v_game.min_per_gender then
    raise exception 'the places left are for the other gender' using errcode = 'FT122';
  end if;
  insert into national_team_picks (competition_id, user_id, athlete_id)
  values (v_game.competition_id, v_user, p_athlete);
end $$;
revoke execute on function set_national_team_pick(text, uuid, boolean) from public, anon;
grant execute on function set_national_team_pick(text, uuid, boolean) to authenticated;

-- As in 20261225030000_pentathlon_right_answers.sql; a pick of « Ma sélection » keeps its athlete too.
create or replace function private.athlete_uses(p_athlete uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from entries where athlete_id = p_athlete)
           or exists (select 1 from event_odds where athlete_id = p_athlete) then 'entries' end,
    case when exists (select 1 from event_performances where athlete_id = p_athlete)
           or exists (select 1 from results where athlete_id = p_athlete) then 'performances' end,
    case when exists (select 1 from predictions where p_athlete in (p1, p2, p3))
           or exists (select 1 from frenchtrack_picks where p_athlete in (p1, p2, p3))
           or exists (select 1 from bonus_answers where answer = p_athlete::text)
           or exists (select 1 from bonus_questions where p_athlete::text = any (correct_answers))
           or exists (select 1 from national_team_picks where athlete_id = p_athlete)
         then 'predictions' end,
    case when exists (select 1 from manager_awards where athlete_id = p_athlete)
           or exists (select 1 from manager_bids where athlete_id = p_athlete)
           or exists (select 1 from manager_drafts where athlete_id = p_athlete)
           or exists (select 1 from manager_round_bids where athlete_id = p_athlete)
           or exists (select 1 from manager_lineups where p_athlete = any (athlete_ids))
           or exists (select 1 from manager_lineup_entries where athlete_id = p_athlete)
         then 'manager' end
  ], null)
$$;
revoke execute on function private.athlete_uses(uuid) from public, anon, authenticated;

-- As in 20261224120000_express_evening_keeps_its_rows.sql; the picks of « Ma sélection » follow the
-- athlete kept, once for a player who picked both, whatever the lock.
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
    insert into athlete_race_adjustments (athlete_id, season, race_level, delta)
    select p_into, season, race_level, delta from athlete_race_adjustments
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
