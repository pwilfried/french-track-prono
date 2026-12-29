-- #3012: a result corrected once a Manager season is over makes its honours again (owner's
-- decision, 29 Dec. 2026, instead of « scores computed again no longer change the honours »): the
-- first of the corrected standings is champion. Only an official correction does: a results sheet
-- sent again with other lines, then the Manager scores computed from it. A computation run again, a
-- player gone, a competition deleted or an athlete merged change nothing.

-- 1. What the honours keep ------------------------------------------------------------------------

alter table manager_honours
  -- The Manager scores the honours were made from: [{round, user_id, total, athletes}]. A correction
  -- replaces those of its matchday only.
  add column scores jsonb not null default '[]' check (jsonb_typeof(scores) = 'array'),
  -- The competitions whose results were corrected, their Manager scores not computed again yet.
  add column corrected uuid[] not null default '{}',
  -- The last change of champion by a correction: when, and who held the title (null: their account
  -- is gone, or the place was empty).
  add column champion_changed_at timestamptz,
  add column former_champion_id uuid references profiles (id) on delete set null;

-- The Manager scores of a league, matchday by matchday.
create function private.manager_season_scores(p_league uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'round', m.round, 'user_id', s.user_id, 'total', s.total,
           'athletes', (select coalesce(jsonb_agg(jsonb_build_object(
                                 'athlete_id', x ->> 'athlete_id', 'total', (x ->> 'total')::int)),
                               '[]'::jsonb)
                        from jsonb_array_elements(s.athletes) x))
         order by m.round, s.user_id), '[]'::jsonb)
  from manager_matchdays m
  join manager_scores s on s.league_id = m.league_id and s.competition_id = m.competition_id
  where m.league_id = p_league
$$;
revoke execute on function private.manager_season_scores(uuid) from public, anon, authenticated;

update manager_honours set scores = private.manager_season_scores(league_id);

-- 2. The honours, made from scores ----------------------------------------------------------------

-- The computation of private.close_manager_season(), from scores given (private.manager_season_scores)
-- and the participants in the order they joined, which decides a full tie. A place nobody holds
-- comes last; first, it leaves no champion.
create function private.manager_palmares(p_league uuid, p_scores jsonb, p_players uuid[])
returns table (champion_id uuid, standings jsonb, duels jsonb, players jsonb)
language sql stable security definer set search_path = public as $$
  with scores as (
    select x.round, x.user_id, x.total, x.athletes
    from jsonb_to_recordset(p_scores) as x(round int, user_id uuid, total int, athletes jsonb)
  ),
  duels as (
    select f.round, f.home_id, f.away_id,
           coalesce(h.total, 0) as home_score, coalesce(a.total, 0) as away_score
    from manager_fixtures f
    join manager_matchdays m on m.league_id = f.league_id and m.round = f.round
    left join scores h on h.round = f.round and h.user_id = f.home_id
    left join scores a on a.round = f.round and a.user_id = f.away_id
    where f.league_id = p_league and not m.bonus
      and exists (select 1 from scores s where s.round = f.round)
  ),
  sides as (
    select home_id as user_id, home_score as scored, away_score as conceded from duels
    union all
    select away_id, away_score, home_score from duels
  ),
  everyone as (
    select u.user_id, u.n from unnest(p_players) with ordinality as u(user_id, n)
    union all
    select f.user_id, null
    from (select home_id as user_id from manager_fixtures where league_id = p_league
          union select away_id from manager_fixtures where league_id = p_league) f
    where f.user_id <> all (p_players)
  ),
  totals as (
    select e.user_id, e.n,
           count(s.user_id)::int as played,
           count(*) filter (where s.scored > s.conceded)::int as wins,
           count(*) filter (where s.scored = s.conceded)::int as draws,
           count(*) filter (where s.scored < s.conceded)::int as losses,
           coalesce(sum(s.scored), 0)::int as scored,
           coalesce(sum(s.conceded), 0)::int as conceded
    from everyone e
    left join sides s on s.user_id = e.user_id
    group by e.user_id, e.n
  ),
  ranked as (
    select t.*, t.scored - t.conceded as difference, 3 * t.wins + t.draws as points,
           rank() over w as rank,
           row_number() over (w_tie) as position
    from totals t
    window w as (order by 3 * t.wins + t.draws desc, t.wins desc, t.scored - t.conceded desc,
                          t.scored desc),
           w_tie as (order by 3 * t.wins + t.draws desc, t.wins desc,
                              t.scored - t.conceded desc, t.scored desc, t.n, t.user_id)
  ),
  athlete_points as (
    select s.user_id, (x ->> 'athlete_id')::uuid as athlete_id,
           sum((x ->> 'total')::int)::int as points
    from scores s
    cross join lateral jsonb_array_elements(s.athletes) as x
    group by 1, 2
  ),
  best as (
    select distinct on (p.user_id) p.user_id, p.athlete_id, coalesce(a.name, '?') as name, p.points
    from athlete_points p
    left join athletes a on a.id = p.athlete_id
    order by p.user_id, p.points desc, a.name, p.athlete_id
  ),
  manager_points as (
    select s.user_id, sum(s.total)::int as points from scores s group by s.user_id
  )
  select (select r.user_id from ranked r join profiles p on p.id = r.user_id where r.position = 1),
         (select jsonb_agg(jsonb_build_object(
                   'user_id', r.user_id, 'rank', r.rank, 'played', r.played, 'wins', r.wins,
                   'draws', r.draws, 'losses', r.losses, 'scored', r.scored,
                   'conceded', r.conceded, 'difference', r.difference, 'points', r.points)
                 order by r.position)
          from ranked r),
         coalesce((select jsonb_agg(jsonb_build_object(
                             'round', d.round, 'home_id', d.home_id, 'away_id', d.away_id,
                             'home_score', d.home_score, 'away_score', d.away_score)
                           order by d.round, d.home_id)
                   from duels d), '[]'::jsonb),
         (select jsonb_agg(jsonb_build_object(
                   'user_id', u.user_id, 'manager_points', coalesce(mp.points, 0),
                   'best_athlete', case when b.user_id is null then null
                                   else jsonb_build_object('athlete_id', b.athlete_id,
                                                           'name', b.name, 'points', b.points)
                                   end)
                 order by u.n)
          from unnest(p_players) with ordinality as u(user_id, n)
          left join manager_points mp on mp.user_id = u.user_id
          left join best b on b.user_id = u.user_id)
$$;
revoke execute on function private.manager_palmares(uuid, jsonb, uuid[])
  from public, anon, authenticated;

-- As in force, the computation apart and the scores kept with the honours.
create or replace function private.close_manager_season(p_league uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_scores jsonb;
begin
  if exists (select 1 from manager_honours where league_id = p_league)
     or not exists (select 1 from manager_matchdays
                    where league_id = p_league and competition_id is not null)
     or exists (select 1 from manager_matchdays m
                where m.league_id = p_league and m.competition_id is not null
                  and not exists (select 1 from manager_scores s
                                  where s.league_id = p_league
                                    and s.competition_id = m.competition_id)) then
    return false;
  end if;
  v_scores := private.manager_season_scores(p_league);
  insert into manager_honours (league_id, champion_id, standings, duels, players, scores)
  select p_league, h.champion_id, h.standings, h.duels, h.players, v_scores
  from private.manager_palmares(p_league, v_scores,
         (select array_agg(m.user_id order by m.joined_at, m.user_id)
          from manager_members m where m.league_id = p_league)) h
  on conflict (league_id) do nothing;
  return found;
end $$;

-- 3. The correction -------------------------------------------------------------------------------

-- What reminder_log keeps of a change of champion told.
create function private.manager_title_ref(p_league uuid, p_at timestamptz) returns text
language sql immutable set search_path = public as $$
  select p_league || ':' || (extract(epoch from p_at) * 1000000)::bigint
$$;
revoke execute on function private.manager_title_ref(uuid, timestamptz)
  from public, anon, authenticated;

-- The honours of a finished season made again, once the Manager scores of a corrected competition
-- are computed. The other matchdays keep the scores they were frozen with. True when they were.
create function private.correct_manager_honours(p_league uuid, p_competition uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v manager_honours;
  v_new record;
  v_scores jsonb;
  v_season int;
  v_name text;
  v_podium jsonb;
  v_untold boolean;
  v_former uuid;
begin
  select * into v from manager_honours
  where league_id = p_league and p_competition = any (corrected) for update;
  if not found then
    return false;
  end if;

  select coalesce(jsonb_agg(x order by (x ->> 'round')::int, x ->> 'user_id'), '[]'::jsonb)
  into v_scores
  from (select k as x from jsonb_array_elements(v.scores) k
        where (k ->> 'round')::int not in (select m.round from manager_matchdays m
                                           where m.league_id = p_league
                                             and m.competition_id = p_competition)
        union all
        select k from jsonb_array_elements(private.manager_season_scores(p_league)) k
        where (k ->> 'round')::int in (select m.round from manager_matchdays m
                                       where m.league_id = p_league
                                         and m.competition_id = p_competition)) s;
  -- The players of the honours are in the order they joined, those gone since included.
  select * into v_new
  from private.manager_palmares(p_league, v_scores,
         (select array_agg((p ->> 'user_id')::uuid order by n)
          from jsonb_array_elements(v.players) with ordinality as x(p, n)));
  update manager_honours
     set champion_id = v_new.champion_id, standings = v_new.standings, duels = v_new.duels,
         players = v_new.players, scores = v_scores,
         corrected = array_remove(corrected, p_competition)
   where league_id = p_league;

  if v.standings #>> '{0,user_id}' is distinct from v_new.standings #>> '{0,user_id}' then
    -- A change nobody was told of yet is one with this one; undone, there is nothing to tell.
    v_untold := v.champion_changed_at is not null
      and not exists (select 1 from reminder_log g
                      where g.kind = 'title_change'
                        and g.ref = private.manager_title_ref(p_league, v.champion_changed_at));
    v_former := case when v_untold then v.former_champion_id else v.champion_id end;
    if v_untold and v_former is not distinct from v_new.champion_id then
      update manager_honours set former_champion_id = null, champion_changed_at = null
      where league_id = p_league;
    else
      update manager_honours set former_champion_id = v_former, champion_changed_at = now()
      where league_id = p_league;
    end if;
  end if;

  -- The trophies of the season, when they are drawn already (#822): the draw would find them right,
  -- so it announces nothing more. Not drawn yet, it reads these honours.
  select t.season, t.league_name into v_season, v_name
  from trophies t where t.kind = 'manager' and t.league_id = p_league limit 1;
  if found then
    select coalesce(jsonb_agg(jsonb_build_object('user_id', p.id, 'rank', x.rank)
                              order by x.rank, p.id::text), '[]'::jsonb) into v_podium
    from jsonb_to_recordset(v_new.standings) as x(user_id uuid, rank int)
    join profiles p on p.id = x.user_id
    where x.rank <= 3;
    delete from trophies t
    where t.kind = 'manager' and t.league_id = p_league and t.season = v_season
      and not exists (select 1 from jsonb_array_elements(v_podium) x
                      where (x ->> 'user_id')::uuid = t.user_id);
    insert into trophies (user_id, season, kind, metal, league_id, league_name, animal)
    select (x ->> 'user_id')::uuid, v_season, 'manager',
           (array['gold', 'silver', 'bronze'])[(x ->> 'rank')::int], p_league, v_name, 'lievre'
    from jsonb_array_elements(v_podium) x
    on conflict (user_id, season, kind,
                 coalesce(league_id, '00000000-0000-0000-0000-000000000000'::uuid))
    do update set metal = excluded.metal, awarded_at = now()
    where trophies.metal is distinct from excluded.metal;
    -- « The podium was made again », as the draw would tell it in the feed (trophyMoments).
    if found and v_podium <> '[]'::jsonb then
      insert into manager_moments (league_id, key, kind, user_id, data)
      values (p_league,
              format('trophy:%s:manager:%s:updated:%s', v_season, p_league,
                     (select md5(string_agg(x ->> 'user_id', ',' order by n))
                      from jsonb_array_elements(v_podium) with ordinality as p(x, n))),
              'trophy', (v_podium #>> '{0,user_id}')::uuid,
              jsonb_build_object('trophy', 'manager', 'season', v_season, 'animal', 'lievre',
                                 'updated', true))
      on conflict (league_id, key) do nothing;
    end if;
  end if;
  return true;
end $$;
revoke execute on function private.correct_manager_honours(uuid, uuid)
  from public, anon, authenticated;

-- As in force, then the honours of the finished seasons whose result was corrected. Provisional
-- scores correct nothing: the competition misses a result.
create or replace function private.close_seasons_on_scores() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform private.close_manager_season(l.league_id)
  from (select distinct league_id from added) l
  where not exists (select 1 from manager_scores s
                    where s.league_id = l.league_id and not s.complete);
  perform private.correct_manager_honours(a.league_id, a.competition_id)
  from (select distinct league_id, competition_id from added where complete) a;
  return null;
end $$;

-- As in force; a sheet that differs from the one it replaces is a correction for the seasons over.
create or replace function public.admin_set_performances(p_event uuid, p_lines jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin can enter performances' using errcode = '42501';
  end if;
  if exists (select 1 from events where id = p_event and cancelled_at is not null) then
    raise exception 'the event is cancelled' using errcode = 'FT139';
  end if;
  select jsonb_agg(to_jsonb(p) order by p.athlete_id) into v_before
  from event_performances p where p.event_id = p_event;
  delete from event_performances where event_id = p_event;
  insert into event_performances (event_id, athlete_id, status, place, mark, records)
  select p_event, (l ->> 'athlete_id')::uuid, coalesce(l ->> 'status', 'ok'),
         (l ->> 'place')::int, nullif(btrim(l ->> 'mark'), ''),
         array(select jsonb_array_elements_text(coalesce(l -> 'records', '[]'::jsonb)))
  from jsonb_array_elements(p_lines) as l;
  if v_before is distinct from (select jsonb_agg(to_jsonb(p) order by p.athlete_id)
                                from event_performances p where p.event_id = p_event) then
    update manager_honours h set corrected = array_append(h.corrected, e.competition_id)
    from events e
    where e.id = p_event and e.competition_id <> all (h.corrected)
      and exists (select 1 from manager_matchdays m
                  where m.league_id = h.league_id and m.competition_id = e.competition_id);
  end if;
  -- The podium of the predictions, drawn from the sheet.
  delete from results where event_id = p_event;
  insert into results (event_id, athlete_id, rank, mark)
  select event_id, athlete_id, place, mark
  from event_performances
  where event_id = p_event and status = 'ok' and place between 1 and 3;
  perform private.log_admin_action('set_performances', p_event, p_lines);
  perform private.lock_event_on_result(p_event);
end $$;

-- The frozen scores follow a participant who leaves, and an athlete merged, as the rest does.
create or replace function private.move_manager_place(p_league uuid, p_from uuid, p_to uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update manager_fixtures set home_id = p_to where league_id = p_league and home_id = p_from;
  update manager_fixtures set away_id = p_to where league_id = p_league and away_id = p_from;
  update manager_scores set user_id = p_to where league_id = p_league and user_id = p_from;
  update manager_honours
     set standings = replace(standings::text, p_from::text, p_to::text)::jsonb,
         duels = replace(duels::text, p_from::text, p_to::text)::jsonb,
         players = replace(players::text, p_from::text, p_to::text)::jsonb,
         scores = replace(scores::text, p_from::text, p_to::text)::jsonb,
         champion_id = nullif(champion_id, p_from),
         former_champion_id = nullif(former_champion_id, p_from)
   where league_id = p_league;
end $$;

-- 4. What the admin reads before sending a correction ---------------------------------------------

-- How many Manager seasons already over play the competition of an event.
create function admin_finished_manager_seasons(p_event uuid) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin counts the finished seasons' using errcode = '42501';
  end if;
  return (select count(*)::int from manager_honours h
          where exists (select 1 from manager_matchdays m
                        join events e on e.competition_id = m.competition_id
                        where m.league_id = h.league_id and e.id = p_event));
end $$;
revoke execute on function admin_finished_manager_seasons(uuid) from public, anon;
grant execute on function admin_finished_manager_seasons(uuid) to authenticated;

-- 5. The former and the new champion are told, once -----------------------------------------------

alter table reminder_log drop constraint reminder_log_kind_check;
alter table reminder_log add constraint reminder_log_kind_check
  check (kind in ('forgotten', 'recap', 'mercato_round', 'lineup', 'duel_over',
                  'moment_reaction', 'trash_talk', 'mercato_reveal', 'trophy', 'scout',
                  'sabotaged', 'admin_alert', 'community', 'suggestion_done', 'mercato_open',
                  'admin_push', 'replacement_invite', 'replacement_notice', 'replacement_done',
                  'league_admin', 'title_change'));

-- Within 48 hours (a night of quiet hours included), family « Manager ». A name is null when the
-- place is empty or the account gone.
create function private.manager_title_due(p_now timestamptz default now())
returns table (user_id uuid, kind text, evening date, ref text, payload jsonb)
language sql stable security definer set search_path = public as $$
  select p.id, 'title_change'::text, (h.champion_changed_at at time zone 'Europe/Paris')::date,
         private.manager_title_ref(h.league_id, h.champion_changed_at),
         jsonb_build_object('league_id', h.league_id, 'league_name', l.name,
                            'won', p.id = h.champion_id, 'champion', c.pseudo, 'former', f.pseudo)
  from manager_honours h
  join manager_leagues l on l.id = h.league_id
  join profiles p on p.id in (h.champion_id, h.former_champion_id)
  left join profiles c on c.id = h.champion_id
  left join profiles f on f.id = h.former_champion_id
  left join reminder_settings r on r.user_id = p.id
  where h.champion_changed_at > p_now - interval '48 hours' and h.champion_changed_at <= p_now
    and p.blocked_at is null
    and coalesce(r.manager, true)
    and exists (select 1 from push_subscriptions s where s.user_id = p.id)
    and not exists (select 1 from reminder_log g
                    where g.user_id = p.id and g.kind = 'title_change'
                      and g.ref = private.manager_title_ref(h.league_id, h.champion_changed_at))
$$;
revoke execute on function private.manager_title_due(timestamptz) from public, anon, authenticated;

-- private.push_judged and private.merge_athlete, rewritten from their current definitions: a
-- passage not found stops the migration.
do $$
declare
  v_change text[];
  v_def text;
begin
  foreach v_change slice 1 in array array[
    array['private.push_judged(timestamptz)',
          'select * from private.league_admin_due(p_now)',
          'select * from private.league_admin_due(p_now)
          union all
          select * from private.manager_title_due(p_now)'],
    array['private.merge_athlete(uuid, uuid)',
          'set players = replace(players::text, p_from::text, p_into::text)::jsonb
   where players::text like ''%'' || p_from::text || ''%''',
          'set players = replace(players::text, p_from::text, p_into::text)::jsonb,
         scores = replace(scores::text, p_from::text, p_into::text)::jsonb
   where players::text like ''%'' || p_from::text || ''%''
      or scores::text like ''%'' || p_from::text || ''%''']]
  loop
    v_def := pg_get_functiondef(v_change[1]::regprocedure);
    if (length(v_def) - length(replace(v_def, v_change[2], ''))) / length(v_change[2]) <> 1 then
      raise exception 'passage not found once in %', v_change[1];
    end if;
    execute replace(v_def, v_change[2], v_change[3]);
  end loop;
end $$;
