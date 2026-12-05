-- #1225: the season of the game is the athletics one, from the cutover (1 October by default) to
-- the day before the next one, known by the year of the summer it ends in (2027: from 1 October
-- 2026 to 30 September 2027, named « 2026-27 »). One cutover for the whole game, read by everyone,
-- set by an admin of the app with a line in the admin log. Same rule as src/domain/season.ts.
-- The trophies already drawn keep their season: nothing here touches the trophies table.

-- One row. Every update says "where id": pg_safeupdate refuses an update without a where clause.
-- The cutover falls from July to December: earlier, a season would end the summer it starts.
create table season_settings (
  id            boolean primary key default true check (id),
  cutover_month smallint not null default 10 check (cutover_month between 7 and 12),
  cutover_day   smallint not null default 1,
  check (cutover_day between 1 and case when cutover_month in (9, 11) then 30 else 31 end)
);
insert into season_settings default values;
alter table season_settings enable row level security;
create policy read_all on season_settings for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on season_settings from anon, authenticated;
grant select on season_settings to anon, authenticated;

-- The season of a day (Paris time): its year, plus one from the cutover on.
create function season_of(p_day date) returns int
language sql stable set search_path = public as $$
  select extract(year from p_day)::int
         + case when p_day >= make_date(extract(year from p_day)::int, s.cutover_month,
                                        s.cutover_day) then 1 else 0 end
  from season_settings s
$$;
revoke execute on function season_of(date) from public, anon;
grant execute on function season_of(date) to authenticated;

alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover'));

-- Moves the cutover (admins of the app only). A day that does not exist, or one outside July to
-- December: 22023, nothing changes. The admin log keeps the cutover before and after.
create function admin_set_season_cutover(p_month int, p_day int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin sets the season' using errcode = '42501';
  end if;
  if p_month is null or p_day is null or p_month not between 7 and 12
     or p_day not between 1 and (case when p_month in (9, 11) then 30 else 31 end) then
    raise exception 'the cutover is a day from July to December' using errcode = '22023';
  end if;
  select jsonb_build_object('month', cutover_month, 'day', cutover_day) into v_before
  from season_settings where id;
  update season_settings set cutover_month = p_month, cutover_day = p_day where id;
  perform private.log_admin_action('set_season_cutover', null,
    jsonb_build_object('from', v_before, 'to', jsonb_build_object('month', p_month, 'day', p_day)));
end $$;
revoke execute on function admin_set_season_cutover(int, int) from public, anon;
grant execute on function admin_set_season_cutover(int, int) to authenticated;

-- As in 20261129190000_league_jokers_in_moments_and_trophies_marks.sql, with the athletics
-- season: a predictions league belongs to the season of its last competition's last day, a
-- Manager league to the season of the day its season ended, Paris time.
create or replace function admin_trophy_facts(p_season integer)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin draws the trophies' using errcode = '42501';
  end if;
  with season_leagues as (
    select lc.league_id
    from league_competitions lc join competitions c on c.id = lc.competition_id
    group by lc.league_id
    having season_of(max(c.ends_on)) = p_season
  ),
  league_json as (
    select jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'members', private.league_member_periods(l.id),
      'competitions', (select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on,
                                                           'added_at', lc.added_at)
                                        order by c.ends_on, c.slug)
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', coalesce((select jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)
                                             order by f.family)
                            from league_families f where f.league_id = l.id), '[]'::jsonb),
      'jokers', coalesce((select jsonb_agg(jsonb_build_object(
                                  'user_id', jp.user_id,
                                  'event_id', jp.event_id,
                                  'kind', jp.kind,
                                  'target_id', jp.target_id,
                                  'mark', jp.mark,
                                  'played_at', jp.played_at,
                                  'missed', private.joker_given_back(jp.league_id, jp.user_id,
                                                                     jp.event_id, jp.kind))
                                           order by jp.event_id, jp.user_id)
                          from league_joker_plays jp where jp.league_id = l.id), '[]'::jsonb)
    ) as j
    from leagues l join season_leagues s on s.league_id = l.id
  )
  select jsonb_build_object(
    'witness_id', (select witness_id from trophy_settings),
    'competitions', coalesce((
      select jsonb_agg(jsonb_build_object('slug', c.slug, 'ends_on', c.ends_on)
                       order by c.ends_on, c.slug)
      from competitions c
      where season_of(c.ends_on) = p_season
         or exists (select 1 from league_competitions lc join season_leagues s using (league_id)
                    where lc.competition_id = c.id)), '[]'::jsonb),
    'leagues', coalesce((select jsonb_agg(j) from league_json), '[]'::jsonb),
    'manager', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', h.league_id,
               'league_name', coalesce(ml.name, ''),
               'ended_at', h.ended_at,
               'standings', (select jsonb_agg(jsonb_build_object('user_id', x ->> 'user_id',
                                                                 'rank', (x ->> 'rank')::int))
                             from jsonb_array_elements(h.standings) x))
             order by h.ended_at, h.league_id)
      from manager_honours h left join manager_leagues ml on ml.id = h.league_id
      where season_of((h.ended_at at time zone 'Europe/Paris')::date) = p_season), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- As in 20261115060000_frenchtrack_moment.sql, over the athletics season (`p_year`: the season).
create or replace function frenchtrack_challenges(p_year int)
returns table (event_id uuid, slug text, discipline text, gender char(1), starts_at timestamptz,
               lock_at timestamptz, points int, mine int, scored_at timestamptz, scores int[])
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, e.slug, e.discipline, e.gender, e.starts_at, e.lock_at,
           case when e.lock_at <= now() then f.points end,
           case when e.lock_at <= now() and f.points is not null then
             (select s.points from score_events s
              where s.event_id = e.id and s.source = 'prediction' and s.user_id = auth.uid())
           end,
           case when e.lock_at <= now() and f.points is not null then f.scored_at end,
           case when e.lock_at <= now() and f.points is not null then
             array(select s.points from score_events s
                   where s.event_id = e.id and s.source = 'prediction'
                     and not is_blocked(s.user_id)
                   order by s.points)
           else '{}'::int[] end
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    where season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
    order by e.starts_at, e.id;
end $$;

-- As in 20261115010000_frenchtrack_challenge.sql, over the athletics season.
create or replace function frenchtrack_season(p_year int)
returns table (event_id uuid, frenchtrack_points int, user_id uuid, pseudo text,
               bib_number smallint, bib_color text, points int)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, f.points, s.user_id, p.pseudo, p.bib_number, p.bib_color, s.points
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join score_events s on s.event_id = e.id and s.source = 'prediction'
    join profiles p on p.id = s.user_id
    where f.points is not null and e.lock_at <= now()
      and season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
      and not is_blocked(s.user_id)
    order by e.id, s.user_id;
end $$;
