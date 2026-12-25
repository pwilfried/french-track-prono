-- « Ma sélection » (#2342, #2098, boards/2098 overview 7): before a major championship, each
-- player picks their own French team. The admin sets every rule, championship by championship, and
-- publishes once; after it nothing moves, enforced by the database, even for its owner.
--
-- `national_team_games`: one row per competition. The named checks are the bounds of
-- `src/domain/national-team.ts`; the adapter reads which one broke from its name.
--
-- Error codes: FT113 a published game changed; FT114 no game to publish; FT115 the lock passed, or
-- not before the championship; FT116 fewer French athletes in the app than athletes to pick;
-- FT117 not enough French women or men for the minimum per gender.

create table national_team_games (
  competition_id     uuid primary key references competitions(id) on delete cascade,
  -- Opens to the players at midnight, Paris time, of this day.
  opens_on           date not null,
  lock_at            timestamptz not null,
  team_size          int not null,
  min_per_gender     int not null,
  selection_points   int not null,
  rare_bonus         int not null,
  -- Rare: picked by less than this share of the players, from this many players on.
  rare_below_percent int not null,
  rare_min_players   int not null,
  -- Points of the 1st to the 8th of an individual final.
  final_points       int[] not null,
  published_at       timestamptz,
  constraint national_team_games_dates
    check ((opens_on::timestamp at time zone 'Europe/Paris') < lock_at),
  constraint national_team_games_size check (team_size between 1 and 50),
  constraint national_team_games_gender
    check (min_per_gender >= 0 and min_per_gender * 2 <= team_size),
  constraint national_team_games_points
    check (selection_points between 0 and 1000 and rare_bonus between 0 and 1000
           and array_ndims(final_points) = 1 and cardinality(final_points) = 8
           and array_position(final_points, null) is null
           and 0 <= all (final_points) and 1000 >= all (final_points)),
  constraint national_team_games_rare
    check (rare_below_percent between 1 and 100 and rare_min_players between 1 and 100000)
);

-- A player reads a published game of a published competition (the competitions they read are
-- filtered by their own policy). Nobody writes but the admin functions.
alter table national_team_games enable row level security;
create policy read_published on national_team_games for select to authenticated
  using (published_at is not null
         and exists (select 1 from competitions c where c.id = competition_id));
revoke all on national_team_games from anon, authenticated;
grant select on national_team_games to authenticated;

-- Nothing moves once published, whoever writes. A published game goes with its competition.
create function private.national_team_frozen() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.published_at is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE'
     and not exists (select 1 from competitions where id = old.competition_id) then
    return old;
  end if;
  raise exception 'a published national team game does not change' using errcode = 'FT113';
end $$;
revoke execute on function private.national_team_frozen() from public, anon, authenticated;
create trigger national_team_frozen before update or delete on national_team_games
  for each row execute function private.national_team_frozen();

-- The competition of a slug, for an admin with a second factor only (42501). FT004: unknown.
create function private.national_team_competition(p_slug text) returns competitions
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition competitions;
begin
  if not is_admin() then
    raise exception 'only an admin sets a national team game' using errcode = '42501';
  end if;
  select * into v_competition from competitions where slug = p_slug;
  if not found then
    raise exception 'unknown competition' using errcode = 'FT004';
  end if;
  return v_competition;
end $$;
revoke execute on function private.national_team_competition(text)
  from public, anon, authenticated;

-- The French athletes a player can pick, by gender (relay teams left out).
create function private.french_athletes() returns table (women int, men int)
language sql stable set search_path = public as $$
  select count(*) filter (where gender = 'F')::int, count(*) filter (where gender = 'M')::int
  from athletes where country_code = 'FRA' and kind = 'athlete'
$$;
revoke execute on function private.french_athletes() from public, anon, authenticated;

-- The settings page: the game (null while none was saved) and the French athletes of the app.
create function admin_national_team(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
begin
  return jsonb_build_object(
    'game', (select to_jsonb(g) - 'competition_id' from national_team_games g
             where g.competition_id = v_competition.id),
    'french', (select to_jsonb(f) from private.french_athletes() f));
end $$;
revoke execute on function admin_national_team(text) from public, anon;
grant execute on function admin_national_team(text) to authenticated;

-- Saves the draft, replacing the previous one. The bounds are the table checks (23514); FT113
-- once published.
create function admin_save_national_team(
  p_slug text, p_opens_on date, p_lock_at timestamptz, p_team_size int, p_min_per_gender int,
  p_selection_points int, p_rare_bonus int, p_rare_below_percent int, p_rare_min_players int,
  p_final_points int[]
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
begin
  insert into national_team_games as g
    (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
     rare_below_percent, rare_min_players, final_points)
  values (v_competition.id, p_opens_on, p_lock_at, p_team_size, p_min_per_gender,
          p_selection_points, p_rare_bonus, p_rare_below_percent, p_rare_min_players,
          p_final_points)
  on conflict (competition_id) do update set
    opens_on = excluded.opens_on, lock_at = excluded.lock_at, team_size = excluded.team_size,
    min_per_gender = excluded.min_per_gender, selection_points = excluded.selection_points,
    rare_bonus = excluded.rare_bonus, rare_below_percent = excluded.rare_below_percent,
    rare_min_players = excluded.rare_min_players, final_points = excluded.final_points;
end $$;
revoke execute on function admin_save_national_team(
  text, date, timestamptz, int, int, int, int, int, int, int[]) from public, anon;
grant execute on function admin_save_national_team(
  text, date, timestamptz, int, int, int, int, int, int, int[]) to authenticated;

-- Publishes the draft: the lock still ahead and before the championship, enough French athletes in
-- the app to fill a team. Then nothing moves (national_team_frozen).
create function admin_publish_national_team(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
  v_game        national_team_games;
  v_women       int;
  v_men         int;
begin
  select * into v_game from national_team_games
  where competition_id = v_competition.id for update;
  if not found then
    raise exception 'no national team game to publish' using errcode = 'FT114';
  end if;
  if v_game.published_at is not null then
    raise exception 'a published national team game does not change' using errcode = 'FT113';
  end if;
  if v_game.lock_at <= now()
     or v_game.lock_at > (v_competition.starts_on::timestamp at time zone 'Europe/Paris') then
    raise exception 'the lock must be ahead, before the championship' using errcode = 'FT115';
  end if;
  select women, men into v_women, v_men from private.french_athletes();
  if v_women + v_men < v_game.team_size then
    raise exception 'fewer French athletes than athletes to pick' using errcode = 'FT116';
  end if;
  if least(v_women, v_men) < v_game.min_per_gender then
    raise exception 'not enough French women or men' using errcode = 'FT117';
  end if;
  update national_team_games set published_at = now() where competition_id = v_competition.id;
end $$;
revoke execute on function admin_publish_national_team(text) from public, anon;
grant execute on function admin_publish_national_team(text) to authenticated;
