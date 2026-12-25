-- « Ma sélection », the real selection (#2343, boards/2098 overviews 5 and 8): once the game is
-- locked, the admin enters who is really selected, in several waves, and each player sees how many
-- of their athletes go, their points and « le grand absent ».
--
-- - The points are computed by the domain (decision B, src/domain/national-selection.ts), one value
--   per selected athlete, the same for every player who picked them.
--   admin_publish_national_selection stores the whole selection with its points at once: a wave
--   added or a name corrected is a new list, and a line of the Historique.
-- - Nobody reads the two tables: a player goes through my_national_team, which gives the points of
--   their own athletes and the great absent, and no other share. The admin page gives no count
--   before the lock either.
-- - Blocked players do not count, neither among the players nor in the shares: once fake accounts
--   are blocked, publishing the same list again computes everything without them.
--
-- Error codes: FT114 no published game; FT123 the players can still pick; FT124 the dates of the
-- announcement do not hold; FT125 not a list of 1 to 200 French athletes of the app; 22023 points or
-- great absent out of bounds.

create table national_team_selections (
  competition_id uuid primary key references national_team_games(competition_id) on delete cascade,
  -- The day of the last announcement, and of the next one when there is one.
  announced_on   date not null,
  next_on        date check (next_on > announced_on),
  -- When the players last got their points.
  published_at   timestamptz not null default now(),
  -- « Le grand absent »: the most picked athlete who is not selected, and by which share.
  absent_id      uuid references athletes(id),
  absent_percent int check (absent_percent between 1 and 100),
  check ((absent_id is null) = (absent_percent is null))
);
create table national_team_selected (
  competition_id uuid not null references national_team_selections(competition_id) on delete cascade,
  athlete_id     uuid not null references athletes(id),
  -- Picked by few players: the points hold the bonus.
  rare           boolean not null,
  points         int not null check (points >= 0),
  primary key (competition_id, athlete_id)
);
create index on national_team_selections (absent_id);
create index on national_team_selected (athlete_id);
alter table national_team_selections enable row level security;
alter table national_team_selected enable row level security;
revoke all on national_team_selections, national_team_selected from anon, authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices', 'set_club_min_players',
                    'edit_discipline_sheet', 'exclude_from_ranking', 'dismiss_podium_flag', 'set_trophy_witness',
                    'set_pentathlon_answer', 'rank_pentathlon',
                    'set_national_selection',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- As in 20261225060000_national_team_picks.sql, with the announcement: from the lock on only,
-- whatever is stored, and the points of the player's own athletes only.
create or replace function my_national_team(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'lock_at', g.lock_at, 'team_size', g.team_size, 'min_per_gender', g.min_per_gender,
    'selection_points', g.selection_points, 'rare_bonus', g.rare_bonus,
    'rare_below_percent', g.rare_below_percent, 'rare_min_players', g.rare_min_players,
    'final_points', g.final_points,
    'picks', coalesce((
      select jsonb_agg(private.national_team_athlete(a) order by p.picked_at, a.id)
      from national_team_picks p join athletes a on a.id = p.athlete_id
      where p.competition_id = g.competition_id and p.user_id = auth.uid()), '[]'),
    'announcement', (
      select jsonb_build_object(
        'announced_on', s.announced_on, 'next_on', s.next_on,
        'selected', coalesce((
          select jsonb_agg(jsonb_build_object('id', d.athlete_id, 'points', d.points,
                                              'rare', d.rare))
          from national_team_selected d
          join national_team_picks p on p.competition_id = d.competition_id
                                    and p.athlete_id = d.athlete_id and p.user_id = auth.uid()
          where d.competition_id = s.competition_id), '[]'),
        'great_absent', (
          select private.national_team_athlete(a) || jsonb_build_object('percent', s.absent_percent)
          from athletes a where a.id = s.absent_id))
      from national_team_selections s
      where s.competition_id = g.competition_id and g.lock_at <= now()))
  from private.open_national_team(p_slug) g
  where auth.uid() is not null
$$;
revoke execute on function my_national_team(text) from public, anon;
grant execute on function my_national_team(text) to authenticated;

-- The page of the real selection: the lock, the rules of the announcement, how many players made
-- their team and how many picked each athlete (null before the lock), the French athletes with the
-- other spellings of their name, and what is published. Null while no game is published.
create function admin_national_selection(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
begin
  return (
    select jsonb_build_object(
      'lock_at', g.lock_at, 'selection_points', g.selection_points, 'rare_bonus', g.rare_bonus,
      'rare_below_percent', g.rare_below_percent, 'rare_min_players', g.rare_min_players,
      'players', (select count(distinct p.user_id)
                  from national_team_picks p join profiles u on u.id = p.user_id
                  where p.competition_id = g.competition_id and u.blocked_at is null),
      'counts', case when g.lock_at <= now() then coalesce((
        select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'picks', c.picks))
        from (select a.id, a.name, count(*) as picks
              from national_team_picks p
              join profiles u on u.id = p.user_id
              join athletes a on a.id = p.athlete_id
              where p.competition_id = g.competition_id and u.blocked_at is null
              group by a.id) c), '[]') end,
      'french', coalesce((
        select jsonb_agg(private.national_team_athlete(a) || jsonb_build_object(
          'variants', array(select v.name from athlete_name_variants v
                            where v.athlete_id = a.id order by v.name)) order by a.name, a.id)
        from athletes a
        where a.country_code = 'FRA' and a.kind = 'athlete' and a.gender in ('F', 'M')), '[]'),
      'selection', (
        select jsonb_build_object(
          'announced_on', s.announced_on, 'next_on', s.next_on, 'published_at', s.published_at,
          'athletes', coalesce((
            select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name) order by a.name, a.id)
            from national_team_selected d join athletes a on a.id = d.athlete_id
            where d.competition_id = s.competition_id), '[]'))
        from national_team_selections s where s.competition_id = g.competition_id))
    from national_team_games g
    where g.competition_id = v_competition.id and g.published_at is not null);
end $$;
revoke execute on function admin_national_selection(text) from public, anon;
grant execute on function admin_national_selection(text) to authenticated;

-- What the Historique compares, and what tells a real change from the same publication again.
create function private.national_selection_state(p_competition uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'announced_on', to_char(s.announced_on, 'DD/MM/YYYY'),
    'next_on', to_char(s.next_on, 'DD/MM/YYYY'),
    'athletes', coalesce((
      select jsonb_agg(a.name order by a.name, a.id)
      from national_team_selected d join athletes a on a.id = d.athlete_id
      where d.competition_id = p_competition), '[]'),
    'points', coalesce((
      select jsonb_object_agg(d.athlete_id, d.points) from national_team_selected d
      where d.competition_id = p_competition), '{}'),
    'absent', jsonb_build_array(s.absent_id, s.absent_percent))
  from national_team_selections s where s.competition_id = p_competition
$$;
revoke execute on function private.national_selection_state(uuid)
  from public, anon, authenticated;

-- Publishes the whole selection, replacing the previous one, with the points the domain computed:
-- p_athletes = [{"id", "points", "rare"}]. The same publication again changes nothing.
create function admin_publish_national_selection(
  p_slug text, p_announced_on date, p_next_on date, p_athletes jsonb, p_absent uuid,
  p_absent_percent int
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_competition competitions := private.national_team_competition(p_slug);
  v_game   national_team_games;
  v_before jsonb;
  v_after  jsonb;
begin
  -- One admin at a time: the list and its points always go together.
  select * into v_game from national_team_games
  where competition_id = v_competition.id and published_at is not null for update;
  if not found then
    raise exception 'no published national team game' using errcode = 'FT114';
  end if;
  if v_game.lock_at > now() then
    raise exception 'the players can still pick' using errcode = 'FT123';
  end if;
  if p_announced_on is null or p_announced_on > (now() at time zone 'Europe/Paris')::date
     or p_announced_on < (v_game.lock_at at time zone 'Europe/Paris')::date
     or p_next_on <= p_announced_on then
    raise exception 'an announcement after the lock, not ahead' using errcode = 'FT124';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 200
     or (select count(distinct a.id)
         from jsonb_array_elements(p_athletes) x
         join athletes a on a.id::text = x ->> 'id'
         where a.country_code = 'FRA' and a.kind = 'athlete' and a.gender in ('F', 'M'))
        <> jsonb_array_length(p_athletes) then
    raise exception 'not a list of French athletes' using errcode = 'FT125';
  end if;
  if exists (select 1 from jsonb_array_elements(p_athletes) x
             where jsonb_typeof(x -> 'rare') is distinct from 'boolean'
                or jsonb_typeof(x -> 'points') is distinct from 'number'
                or (x ->> 'points')::numeric <> v_game.selection_points
                     + case when (x ->> 'rare')::boolean then v_game.rare_bonus else 0 end)
     or (p_absent is null) <> (p_absent_percent is null)
     or p_absent_percent not between 1 and 100
     or (p_absent is not null
         and (exists (select 1 from jsonb_array_elements(p_athletes) x
                      where x ->> 'id' = p_absent::text)
              or not exists (select 1 from national_team_picks
                             where competition_id = v_competition.id and athlete_id = p_absent))) then
    raise exception 'points or great absent out of bounds' using errcode = '22023';
  end if;

  v_before := private.national_selection_state(v_competition.id);
  insert into national_team_selections as s
    (competition_id, announced_on, next_on, absent_id, absent_percent)
  values (v_competition.id, p_announced_on, p_next_on, p_absent, p_absent_percent)
  on conflict (competition_id) do update set
    announced_on = excluded.announced_on, next_on = excluded.next_on,
    absent_id = excluded.absent_id, absent_percent = excluded.absent_percent;
  delete from national_team_selected where competition_id = v_competition.id;
  insert into national_team_selected (competition_id, athlete_id, rare, points)
  select v_competition.id, (x ->> 'id')::uuid, (x ->> 'rare')::boolean, (x ->> 'points')::int
  from jsonb_array_elements(p_athletes) x;
  v_after := private.national_selection_state(v_competition.id);
  if v_before is not distinct from v_after then
    return;
  end if;
  update national_team_selections set published_at = now()
  where competition_id = v_competition.id;
  perform private.log_admin_change('set_national_selection', null,
    jsonb_build_object('competition', v_competition.id),
    coalesce(v_before, '{"athletes": [], "next_on": null}') - 'points' - 'absent',
    v_after - 'points' - 'absent', false);
end $$;
revoke execute on function admin_publish_national_selection(text, date, date, jsonb, uuid, int)
  from public, anon;
grant execute on function admin_publish_national_selection(text, date, date, jsonb, uuid, int)
  to authenticated;

-- As in 20261224180000_admin_import_program.sql, with one more source: the selected athletes
-- the app did not know.
create or replace function admin_create_athletes(p_athletes jsonb, p_source text default 'meeting_import')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  base text;
  candidate text;
  n int;
  new_id uuid;
  made jsonb := '[]'::jsonb;
  v_name text;
  v_key text;
  v_country text;
  v_gender text;
  v_birth date;
begin
  if not is_admin() then
    raise exception 'only an admin can add an athlete' using errcode = '42501';
  end if;
  if jsonb_typeof(p_athletes) is distinct from 'array'
     or jsonb_array_length(p_athletes) not between 1 and 100
     or p_source is null or p_source not in ('meeting_import', 'start_list', 'program_pdf',
                                               'national_selection') then
    raise exception 'between 1 and 100 athletes' using errcode = '22023';
  end if;
  for item in select * from jsonb_array_elements(p_athletes) loop
    v_name := regexp_replace(trim(item ->> 'name'), '\s+', ' ', 'g');
    v_key := regexp_replace(lower(extensions.unaccent(v_name)), '[^a-z0-9]', '', 'g');
    v_country := upper(item ->> 'country');
    v_gender := item ->> 'gender';
    v_birth := nullif(item ->> 'birth_date', '')::date;
    base := item ->> 'slug';
    if v_name is null or char_length(v_name) not between 2 and 120 or v_key = ''
       or v_name ~ '[<>[:cntrl:]]' or v_country !~ '^[A-Z]{3}$'
       or v_gender is null or v_gender not in ('F', 'M', 'X')
       or base is null or base !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(base) > 120 then
      raise exception 'invalid athlete' using errcode = '22023';
    end if;
    if exists (
      select 1 from athletes a
      where regexp_replace(lower(extensions.unaccent(a.name)), '[^a-z0-9]', '', 'g') = v_key
        and (a.birth_date is null or v_birth is null or a.birth_date = v_birth)
    ) then
      raise exception 'athlete already in the catalogue' using errcode = '23505';
    end if;
    candidate := base;
    n := 1;
    while exists (select 1 from athletes where slug = candidate) loop
      n := n + 1;
      candidate := base || '-' || n;
    end loop;
    insert into athletes (slug, name, country_code, gender, birth_date)
    values (candidate, v_name, v_country, v_gender, v_birth)
    returning id into new_id;
    made := made || jsonb_build_array(jsonb_build_object(
      'index', (item ->> 'index')::int, 'athlete', new_id, 'slug', candidate));
  end loop;
  perform private.log_admin_action('edit_athlete', null,
    jsonb_build_object('created_athletes', jsonb_array_length(made), 'source', p_source));
  return made;
end $$;
revoke execute on function admin_create_athletes(jsonb, text) from public, anon;
grant execute on function admin_create_athletes(jsonb, text) to authenticated;

-- As in 20261225060000_national_team_picks.sql; a selected athlete and a great absent keep their
-- athlete too.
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
           or exists (select 1 from national_team_selected where athlete_id = p_athlete)
           or exists (select 1 from national_team_selections where absent_id = p_athlete)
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

-- As in 20261225060000_national_team_picks.sql; the real selection follows the athlete kept, with
-- the points it had. An athlete now selected is no longer the great absent. The shares are computed
-- again by the next publication.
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
