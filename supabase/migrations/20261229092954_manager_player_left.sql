-- #2954: a participant who leaves a Manager league during the season (account deleted, or removed
-- by an admin) leaves an empty team. Their head-to-heads already played no longer move: scores,
-- championship points and standings. The ones to come are played against it: it scores 0. The place
-- takes a random id in the schedule, the scores and the honours: nothing of the account stays. The
-- app shows a side that is no longer a participant under one name.

-- A side of a head-to-head and the holder of a score may now be an empty place.
alter table manager_fixtures drop constraint manager_fixtures_home_id_fkey,
                             drop constraint manager_fixtures_away_id_fkey;
alter table manager_scores drop constraint manager_scores_league_id_user_id_fkey,
  add constraint manager_scores_league_id_fkey
    foreign key (league_id) references manager_leagues (id) on delete cascade;

-- Everything the season keeps of a place, under another id.
create function private.move_manager_place(p_league uuid, p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update manager_fixtures set home_id = p_to where league_id = p_league and home_id = p_from;
  update manager_fixtures set away_id = p_to where league_id = p_league and away_id = p_from;
  update manager_scores set user_id = p_to where league_id = p_league and user_id = p_from;
  update manager_honours
     set standings = replace(standings::text, p_from::text, p_to::text)::jsonb,
         duels = replace(duels::text, p_from::text, p_to::text)::jsonb,
         players = replace(players::text, p_from::text, p_to::text)::jsonb,
         champion_id = nullif(champion_id, p_from)
   where league_id = p_league;
end $$;
revoke execute on function private.move_manager_place(uuid, uuid, uuid)
  from public, anon, authenticated;

-- The place follows its participant: replaced (#1984), the newcomer has its scores, as the foreign
-- key did; gone, it stays empty. A provisional score goes: its head-to-head is not played yet.
create function private.follow_manager_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    perform private.move_manager_place(old.league_id, old.user_id, new.user_id);
  -- A league being deleted takes everything with it.
  elsif exists (select 1 from manager_leagues where id = old.league_id) then
    delete from manager_scores
    where league_id = old.league_id and user_id = old.user_id and not complete;
    perform private.move_manager_place(old.league_id, old.user_id, gen_random_uuid());
  end if;
  return null;
end $$;
revoke execute on function private.follow_manager_member() from public, anon, authenticated;

create trigger follow_member_deleted after delete on manager_members
  for each row execute function private.follow_manager_member();
create trigger follow_member_replaced after update of user_id on manager_members
  for each row when (old.user_id is distinct from new.user_id)
  execute function private.follow_manager_member();

-- The participants already removed by an admin: their head-to-heads still carry their id.
select private.move_manager_place(g.league_id, g.user_id, gen_random_uuid())
from (select league_id, home_id as user_id from manager_fixtures
      union select league_id, away_id from manager_fixtures) g
where not exists (select 1 from manager_members m
                  where m.league_id = g.league_id and m.user_id = g.user_id);

-- Who is in the standings of a league: its participants, then its empty places (no joined_at).
create function private.manager_players(p_league uuid)
returns table (user_id uuid, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.joined_at from manager_members m where m.league_id = p_league
  union all
  select s.user_id, null
  from (select f.home_id as user_id from manager_fixtures f where f.league_id = p_league
        union select f.away_id from manager_fixtures f where f.league_id = p_league) s
  where not exists (select 1 from manager_members m
                    where m.league_id = p_league and m.user_id = s.user_id)
$$;
revoke execute on function private.manager_players(uuid) from public, anon, authenticated;

-- The scores of a competition that no computation replaces: those of the empty places, whose
-- lineup is gone, and those of their opponents, so that the head-to-head stays as it was played.
create function private.settled_manager_scores(p_competition uuid)
returns table (league_id uuid, user_id uuid)
language sql stable security definer set search_path = public as $$
  with gone as (
    select s.league_id, s.user_id from manager_scores s
    where s.competition_id = p_competition
      and not exists (select 1 from manager_members m
                      where m.league_id = s.league_id and m.user_id = s.user_id)
  )
  select g.league_id, g.user_id from gone g
  union
  select g.league_id, d.opponent_id
  from gone g
  cross join lateral private.manager_duel_side(g.league_id, p_competition, g.user_id) d
$$;
revoke execute on function private.settled_manager_scores(uuid) from public, anon, authenticated;

-- As in force, with the lines of the empty places kept, and none for a player gone meanwhile.
CREATE OR REPLACE FUNCTION public.admin_set_manager_scores(p_competition uuid, p_lines jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_complete boolean := private.competition_complete(p_competition);
begin
  if not is_admin() then
    raise exception 'only an admin can score the Manager' using errcode = '42501';
  end if;
  -- A participant leaving meanwhile waits, or is seen as gone.
  perform 1 from manager_members m
  where (m.league_id, m.user_id) in (select (l ->> 'league_id')::uuid, (l ->> 'user_id')::uuid
                                     from jsonb_array_elements(p_lines) l)
  order by m.league_id, m.user_id for key share;
  -- The head-to-heads against an empty place keep their scores; they count when the matchday does.
  update manager_scores s set complete = v_complete, computed_at = now()
  where s.competition_id = p_competition
    and (s.league_id, s.user_id) in (select * from private.settled_manager_scores(p_competition));
  delete from manager_scores s
  where s.competition_id = p_competition
    and (s.league_id, s.user_id) not in (select * from private.settled_manager_scores(p_competition));
  insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian,
                              bonus, predictions, jokers, joker_effects, athletes, complete)
  select (l ->> 'league_id')::uuid, p_competition, (l ->> 'user_id')::uuid,
         (l ->> 'lined_up')::boolean, (l ->> 'total')::int, (l ->> 'hungarian')::int,
         (l ->> 'bonus')::int, 0, coalesce((l ->> 'jokers')::int, 0),
         coalesce(l -> 'joker_effects', '[]'::jsonb), coalesce(l -> 'athletes', '[]'::jsonb),
         v_complete
  from jsonb_array_elements(p_lines) as l
  join manager_members m on m.league_id = (l ->> 'league_id')::uuid
                        and m.user_id = (l ->> 'user_id')::uuid
  where (m.league_id, m.user_id) not in (select * from private.settled_manager_scores(p_competition));
  perform private.log_admin_action('run_manager_scoring', null, p_lines);
end $function$;

-- As in force, with the empty places in the standings. One of them may be first: the champion has
-- no account, as when they delete it afterwards.
CREATE OR REPLACE FUNCTION private.close_manager_season(p_league uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  with duels as (
    select f.round, f.home_id, f.away_id,
           coalesce(h.total, 0) as home_score, coalesce(a.total, 0) as away_score
    from manager_fixtures f
    join manager_matchdays m on m.league_id = f.league_id and m.round = f.round
    left join manager_scores h
      on h.league_id = f.league_id and h.competition_id = m.competition_id and h.user_id = f.home_id
    left join manager_scores a
      on a.league_id = f.league_id and a.competition_id = m.competition_id and a.user_id = f.away_id
    where f.league_id = p_league and not m.bonus and m.competition_id is not null
  ),
  sides as (
    select home_id as user_id, home_score as scored, away_score as conceded from duels
    union all
    select away_id, away_score, home_score from duels
  ),
  totals as (
    select mm.user_id, mm.joined_at,
           count(s.user_id)::int as played,
           count(*) filter (where s.scored > s.conceded)::int as wins,
           count(*) filter (where s.scored = s.conceded)::int as draws,
           count(*) filter (where s.scored < s.conceded)::int as losses,
           coalesce(sum(s.scored), 0)::int as scored,
           coalesce(sum(s.conceded), 0)::int as conceded
    from private.manager_players(p_league) mm
    left join sides s on s.user_id = mm.user_id
    group by mm.user_id, mm.joined_at
  ),
  ranked as (
    select t.*, t.scored - t.conceded as difference, 3 * t.wins + t.draws as points,
           rank() over w as rank,
           row_number() over (w_tie) as position
    from totals t
    window w as (order by 3 * t.wins + t.draws desc, t.wins desc, t.scored - t.conceded desc,
                          t.scored desc),
           w_tie as (order by 3 * t.wins + t.draws desc, t.wins desc,
                              t.scored - t.conceded desc, t.scored desc, t.joined_at, t.user_id)
  ),
  athlete_points as (
    select s.user_id, (x ->> 'athlete_id')::uuid as athlete_id,
           sum((x ->> 'total')::int)::int as points
    from manager_scores s
    cross join lateral jsonb_array_elements(s.athletes) as x
    where s.league_id = p_league
    group by 1, 2
  ),
  best as (
    select distinct on (p.user_id) p.user_id, p.athlete_id, coalesce(a.name, '?') as name, p.points
    from athlete_points p
    left join athletes a on a.id = p.athlete_id
    order by p.user_id, p.points desc, a.name, p.athlete_id
  ),
  manager_points as (
    select user_id, sum(total)::int as points from manager_scores
    where league_id = p_league group by user_id
  )
  insert into manager_honours (league_id, champion_id, standings, duels, players)
  select p_league,
         (select r.user_id from ranked r join profiles p on p.id = r.user_id where r.position = 1),
         (select jsonb_agg(jsonb_build_object(
                   'user_id', user_id, 'rank', rank, 'played', played, 'wins', wins,
                   'draws', draws, 'losses', losses, 'scored', scored, 'conceded', conceded,
                   'difference', difference, 'points', points) order by position)
          from ranked),
         coalesce((select jsonb_agg(jsonb_build_object(
                             'round', round, 'home_id', home_id, 'away_id', away_id,
                             'home_score', home_score, 'away_score', away_score)
                           order by round, home_id)
                   from duels), '[]'::jsonb),
         (select jsonb_agg(jsonb_build_object(
                   'user_id', mm.user_id, 'manager_points', coalesce(mp.points, 0),
                   'best_athlete', case when b.user_id is null then null
                                   else jsonb_build_object('athlete_id', b.athlete_id,
                                                           'name', b.name, 'points', b.points)
                                   end)
                 order by mm.joined_at, mm.user_id)
          from manager_members mm
          left join manager_points mp on mp.user_id = mm.user_id
          left join best b on b.user_id = mm.user_id
          where mm.league_id = p_league)
  on conflict (league_id) do nothing;
  return found;
end $function$;

-- As in force, with the empty places in the ranks.
CREATE OR REPLACE FUNCTION private.manager_replacement_numbers(p_league uuid, p_user uuid)
 RETURNS TABLE(rank integer, members integer, points integer, athletes integer, rounds_left integer, rounds_total integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with played as (
    select m.round, m.competition_id from manager_matchdays m
    where m.league_id = p_league and not m.bonus and m.competition_id is not null
      and exists (select 1 from manager_scores s
                  where s.league_id = p_league and s.competition_id = m.competition_id)
  ), duels as (
    select f.home_id, f.away_id,
           coalesce(h.total, 0) as home_score, coalesce(a.total, 0) as away_score
    from manager_fixtures f
    join played p on p.round = f.round
    left join manager_scores h on h.league_id = f.league_id
      and h.competition_id = p.competition_id and h.user_id = f.home_id
    left join manager_scores a on a.league_id = f.league_id
      and a.competition_id = p.competition_id and a.user_id = f.away_id
    where f.league_id = p_league
  ), sides as (
    select home_id as user_id, home_score as scored, away_score as conceded from duels
    union all
    select away_id, away_score, home_score from duels
  ), totals as (
    select mm.user_id,
           (3 * count(*) filter (where s.scored > s.conceded)
              + count(*) filter (where s.scored = s.conceded))::int as points,
           count(*) filter (where s.scored > s.conceded)::int as wins,
           coalesce(sum(s.scored - s.conceded), 0)::int as difference,
           coalesce(sum(s.scored), 0)::int as scored
    from private.manager_players(p_league) mm
    left join sides s on s.user_id = mm.user_id
    group by mm.user_id
  ), ranked as (
    select t.user_id, t.points,
           (rank() over (order by t.points desc, t.wins desc, t.difference desc,
                                  t.scored desc))::int as rank
    from totals t
  )
  select r.rank, (select count(*)::int from ranked),
         r.points,
         (select count(*)::int from manager_awards w
          where w.league_id = p_league and w.user_id = p_user),
         (select count(*)::int from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null
            and not exists (select 1 from manager_scores s
                            where s.league_id = p_league and s.competition_id = m.competition_id)),
         (select count(*)::int from manager_matchdays m
          where m.league_id = p_league and m.competition_id is not null)
  from ranked r where r.user_id = p_user
$function$;

-- As in force, the opponent of a head-to-head being possibly gone (no pseudo).
CREATE OR REPLACE FUNCTION private.manager_reminder_candidates(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(user_id uuid, kind text, evening date, ref text, payload jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with players as (
    -- Not blocked, with a device, the family on.
    select p.id as user_id, coalesce(r.lead_minutes, 60) as lead_minutes
    from profiles p
    left join reminder_settings r on r.user_id = p.id
    where p.blocked_at is null
      and coalesce(r.manager, true)
      and exists (select 1 from push_subscriptions s where s.user_id = p.id)
  ),
  rounds as (
    -- Open rounds ending within 2 hours.
    select l.id as league_id, l.name as league_name, o.round, o.ends_at
    from manager_leagues l
    cross join lateral private.manager_open_round(l.id) o
    where l.mercato_opened_at is not null and l.mercato_closed_at is null
      and o.ends_at > p_now and o.ends_at <= p_now + interval '2 hours'
  ),
  mercato_round as (
    select pl.user_id, 'mercato_round'::text as kind,
      (r.ends_at at time zone 'Europe/Paris')::date as evening,
      r.league_id || ':' || r.round as ref,
      jsonb_build_object('league_id', r.league_id, 'league_name', r.league_name,
                         'round', r.round, 'ends_at', r.ends_at) as payload
    from rounds r
    join manager_members m on m.league_id = r.league_id
    join players pl on pl.user_id = m.user_id
    where m.user_id in (select private.manager_recruiters(r.league_id))
  ),
  locks as (
    -- The matchdays of a season under way whose lineups lock within the longest lead (3 h).
    select x.* from (
      select md.league_id, l.name as league_name, c.id as competition_id, c.slug, c.name,
        private.manager_lineup_lock(c.id) as lock_at
      from manager_matchdays md
      join manager_leagues l on l.id = md.league_id
      join competitions c on c.id = md.competition_id
      where l.mercato_closed_at is not null
    ) x
    where x.lock_at > p_now and x.lock_at <= p_now + interval '3 hours'
  ),
  lineup as (
    select pl.user_id, 'lineup'::text as kind,
      (k.lock_at at time zone 'Europe/Paris')::date as evening,
      k.league_id || ':' || k.competition_id as ref,
      jsonb_build_object('league_id', k.league_id, 'league_name', k.league_name,
                         'competition_slug', k.slug, 'competition_name', k.name,
                         'lock_at', k.lock_at) as payload
    from locks k
    join manager_members m on m.league_id = k.league_id
    join players pl on pl.user_id = m.user_id
    where k.lock_at <= p_now + make_interval(mins => pl.lead_minutes)
      and not exists (select 1 from manager_lineups ml
                      where ml.league_id = k.league_id and ml.competition_id = k.competition_id
                        and ml.user_id = m.user_id)
  ),
  duels as (
    -- Head-to-heads whose competition is over and scored less than 24 hours ago.
    select f.league_id, l.name as league_name, f.round, f.home_id, f.away_id,
      coalesce(h.total, 0) as home_score, coalesce(a.total, 0) as away_score, s.scored_at
    from manager_fixtures f
    join manager_leagues l on l.id = f.league_id
    join manager_matchdays md on md.league_id = f.league_id and md.round = f.round
    cross join lateral (select max(ms.computed_at) as scored_at from manager_scores ms
                        where ms.league_id = f.league_id
                          and ms.competition_id = md.competition_id) s
    left join manager_scores h
      on h.league_id = f.league_id and h.competition_id = md.competition_id and h.user_id = f.home_id
    left join manager_scores a
      on a.league_id = f.league_id and a.competition_id = md.competition_id and a.user_id = f.away_id
    where not md.bonus and md.competition_id is not null
      and s.scored_at > p_now - interval '24 hours'
      and exists (select 1 from events e where e.competition_id = md.competition_id)
      and not exists (select 1 from events e
                      where e.competition_id = md.competition_id and e.status <> 'finished')
  ),
  sides as (
    select d.league_id, d.league_name, d.round, d.home_id, d.scored_at,
      d.home_id as user_id, d.away_id as opponent_id, d.home_score as my_score,
      d.away_score as their_score
    from duels d
    union all
    select d.league_id, d.league_name, d.round, d.home_id, d.scored_at,
      d.away_id, d.home_id, d.away_score, d.home_score
    from duels d
  ),
  duel_over as (
    select pl.user_id, 'duel_over'::text as kind,
      (sd.scored_at at time zone 'Europe/Paris')::date as evening,
      sd.league_id || ':' || sd.round as ref,
      jsonb_build_object('league_id', sd.league_id, 'league_name', sd.league_name,
                         'round', sd.round, 'home_id', sd.home_id,
                         'my_score', sd.my_score, 'their_score', sd.their_score,
                         'opponent', o.pseudo) as payload
    from sides sd
    join players pl on pl.user_id = sd.user_id
    left join profiles o on o.id = sd.opponent_id
  ),
  due as (
    select * from mercato_round
    union all
    select * from lineup
    union all
    select * from duel_over
  )
  -- Once per player, kind and round or competition.
  select d.user_id, d.kind, d.evening, d.ref, d.payload
  from due d
  where not exists (select 1 from reminder_log l
                    where l.user_id = d.user_id and l.kind = d.kind and l.ref = d.ref)
$function$;

-- As in force, a side of a head-to-head being possibly gone (no pseudo).
CREATE OR REPLACE FUNCTION public.manager_feed(p_league uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'published', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', m.key, 'kind', m.kind, 'happened_at', m.happened_at, 'pseudo', p.pseudo,
               'bib_number', p.bib_number, 'bib_color', p.bib_color, 'outfit', p.outfit,
               'data', trophy_moment_data(m.kind, m.data))
             order by m.happened_at desc, m.key)
      from manager_moments m
      join profiles p on p.id = m.user_id
      where m.league_id = p_league
        -- A blocked player disappears from the league for the others, their moments too.
        and (m.user_id = auth.uid() or not private.is_blocked(m.user_id))), '[]'),
    'wins', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', b.round, 'athlete_id', b.athlete_id, 'athlete', a.name, 'price', b.amount,
               'user_id', b.user_id, 'pseudo', p.pseudo, 'bib_number', p.bib_number,
               'bib_color', p.bib_color, 'outfit', p.outfit, 'closed_at', r.closed_at)
             order by b.round, b.athlete_id)
      from manager_round_bids b
      join manager_rounds r on r.league_id = b.league_id and r.round = b.round
      join athletes a on a.id = b.athlete_id
      join profiles p on p.id = b.user_id
      where b.league_id = p_league and b.won), '[]'),
    'duels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', f.round, 'competition_name', c.name, 'scored_at', sc.at,
               'home', jsonb_build_object('user_id', f.home_id, 'pseudo', hp.pseudo,
                                          'bib_number', hp.bib_number, 'bib_color', hp.bib_color,
                                          'outfit', hp.outfit,
                                          'score', coalesce(h.total, 0)),
               'away', jsonb_build_object('user_id', f.away_id, 'pseudo', ap.pseudo,
                                          'bib_number', ap.bib_number, 'bib_color', ap.bib_color,
                                          'outfit', ap.outfit,
                                          'score', coalesce(a.total, 0)))
             order by f.round, f.home_id)
      from manager_fixtures f
      join manager_matchdays d on d.league_id = f.league_id and d.round = f.round
      join competitions c on c.id = d.competition_id
      left join profiles hp on hp.id = f.home_id
      left join profiles ap on ap.id = f.away_id
      cross join lateral (select max(s.computed_at) as at from manager_scores s
                          where s.league_id = f.league_id
                            and s.competition_id = d.competition_id) sc
      left join manager_scores h
        on h.league_id = f.league_id and h.competition_id = d.competition_id
       and h.user_id = f.home_id
      left join manager_scores a
        on a.league_id = f.league_id and a.competition_id = d.competition_id
       and a.user_id = f.away_id
      where f.league_id = p_league and not d.bonus and sc.at is not null), '[]'),
    -- « Record perso » that doubled a line (#1250): the starter beat the record of the card.
    'records', coalesce((
      select jsonb_agg(jsonb_build_object(
               'round', md.round, 'competition_name', c.name, 'scored_at', s.computed_at,
               'athlete_id', a.id, 'athlete', a.name, 'user_id', s.user_id, 'pseudo', p.pseudo,
               'bib_number', p.bib_number, 'bib_color', p.bib_color, 'outfit', p.outfit)
             order by md.round, s.user_id)
      from manager_scores s
      join manager_matchdays md on md.league_id = s.league_id
                               and md.competition_id = s.competition_id
      join competitions c on c.id = s.competition_id
      join profiles p on p.id = s.user_id
      cross join lateral jsonb_array_elements(s.joker_effects) e
      join athletes a on a.id = (e ->> 'athlete_id')::uuid
      where s.league_id = p_league and e ->> 'kind' = 'personal_best' and e ->> 'by' = 'me'
        and (e ->> 'points')::int > 0), '[]'),
    -- « Transfert express » (#1249): the athlete signed, the one let go.
    'transfers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'signed_at', t.signed_at, 'athlete', ai.name, 'released', ao.name,
               'user_id', t.user_id, 'pseudo', p.pseudo, 'bib_number', p.bib_number,
               'bib_color', p.bib_color, 'outfit', p.outfit)
             order by t.signed_at, t.user_id)
      from manager_express_transfers t
      join profiles p on p.id = t.user_id
      left join athletes ai on ai.id = t.in_id
      left join athletes ao on ao.id = t.out_id
      where t.league_id = p_league
        and (t.user_id = auth.uid() or not private.is_blocked(t.user_id))), '[]'))
$function$;
