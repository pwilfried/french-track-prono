-- #2583: every ranking and feed read gives the whole outfit of a player (#2579), not their bib only.

-- 1. One shape, built in one place -------------------------------------------------------------------

-- The outfit as the app reads it (src/domain/outfit.ts, outfitOf). Generated: always the columns the
-- checks and the dress_player trigger let through, and nobody writes it. The function and table
-- reads below take this column, so a new part of the outfit is added here only.
alter table profiles add column outfit jsonb not null generated always as (
  json_object('animal': animal, 'pattern': singlet_pattern, 'color': bib_color,
              'patternColor': pattern_color, 'number': bib_number, 'accessory': accessory
              returning jsonb)
) stored;

-- Public as its parts already are, for signed-in players only.
grant select (outfit) on profiles to authenticated;

-- 2. The reads ---------------------------------------------------------------------------------------

-- Each function below is its definition in force plus the outfit: same players, same order, same
-- rights. bib_number and bib_color stay for the app online while this migration runs
-- (docs/SETUP.md, « Migrations rétrocompatibles »); a later version takes them out.

-- A visitor reads the general ranking (#573): the outfit is drawn where the bib was, on the same
-- lines, and tells no more than the pseudo next to it.
drop function ranking_page(text[], text[], text, integer, integer);
create function ranking_page(p_competitions text[], p_previous text[] DEFAULT NULL::text[], p_family text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS TABLE(line_no integer, rank integer, pseudo text, bib_number smallint, bib_color text, club_id uuid, club_name text, points integer, perfect_podiums integer, winners_found integer, change integer, is_me boolean, players integer, outfit jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with now_totals as (
    select * from private.ranking_totals(p_competitions, p_family)
    where p_family is null or auth.uid() is not null
  ), before_totals as (
    select * from private.ranking_totals(
      array(select unnest(p_previous) intersect select unnest(p_competitions)), p_family)
    where p_previous is not null
  ), before_ranks as (
    select b.user_id,
           rank() over (order by b.points desc, b.perfect_podiums desc, b.winners_found desc) as rank
    from before_totals b
  ), ranked as (
    select t.user_id, t.points, t.perfect_podiums, t.winners_found,
           p.pseudo, p.bib_number, p.bib_color, p.outfit, c.id as club_id, c.name as club_name,
           rank() over (order by t.points desc, t.perfect_podiums desc, t.winners_found desc)
             as rank,
           row_number() over (order by t.points desc, t.perfect_podiums desc,
                              t.winners_found desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players,
           coalesce(t.user_id = auth.uid(), false) as is_me
    from now_totals t
    join profiles p on p.id = t.user_id
    left join clubs c on c.id = p.club_id and c.validated
  ), me as (
    select r.line_no, r.rank from ranked r where r.is_me
  ), around as (
    select (select max(r.line_no) from ranked r, me where r.rank < me.rank) as ahead,
           (select min(r.line_no) from ranked r, me where r.rank > me.rank) as behind
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.club_id,
         r.club_name, r.points, r.perfect_podiums, r.winners_found,
         (b.rank - r.rank)::int, r.is_me, r.players::int, r.outfit
  from ranked r
  left join before_ranks b on b.user_id = r.user_id and p_previous is not null
  where (r.line_no > greatest(coalesce(p_offset, 0), 0)
         and r.line_no <= greatest(coalesce(p_offset, 0), 0)
                           + least(greatest(coalesce(p_limit, 50), 0), 100))
     or exists (select 1 from me where abs(r.line_no - me.line_no) <= 2)
     or r.line_no in (select ahead from around union all select behind from around)
  order by r.line_no
$function$;
revoke execute on function ranking_page(text[], text[], text, integer, integer) from public;
grant execute on function ranking_page(text[], text[], text, integer, integer) to anon, authenticated;

drop function evening_ranking(text[], date, boolean);
create function evening_ranking(p_competitions text[], p_today date, p_finals_today boolean DEFAULT false)
 RETURNS TABLE(day date, user_id uuid, pseudo text, bib_number smallint, bib_color text, club_name text, points integer, perfect_podiums integer, winners_found integer, rank integer, change integer, outfit jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with excluded as materialized (
    select * from private.general_exclusions(
      array(select id from competitions where slug = any(p_competitions)))
  ), lines as (
    select s.user_id, s.points,
           s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]' as perfect,
           s.detail -> 'reasons' @> '[{"kind": "exact", "slot": 1}]' as winner,
           ((e.starts_at at time zone 'Europe/Paris') - interval '6 hours')::date as day
    from competitions co
    join score_events s on s.competition_id = co.id
    join events e on e.id = s.event_id
    join profiles p on p.id = s.user_id
    where co.slug = any(p_competitions)
      and not exists (select 1 from excluded x
                      where x.user_id = s.user_id and x.competition_id = co.id)
  ), shown as (
    select case when coalesce(p_finals_today, false) then p_today
                else coalesce((select max(l.day) from lines l
                               where l.points > 0 and l.day <= p_today), p_today)
           end as day
  ), totals as (
    select l.user_id,
           count(*) filter (where l.day = sh.day) as day_lines,
           coalesce(sum(l.points) filter (where l.day = sh.day), 0)::int as day_points,
           count(*) filter (where l.day = sh.day and l.perfect)::int as day_perfect,
           count(*) filter (where l.day = sh.day and l.winner)::int as day_winners,
           count(*) filter (where l.day <= sh.day) as up_lines,
           coalesce(sum(l.points) filter (where l.day <= sh.day), 0) as up_points,
           count(*) filter (where l.day <= sh.day and l.perfect) as up_perfect,
           count(*) filter (where l.day <= sh.day and l.winner) as up_winners,
           count(*) filter (where l.day < sh.day) as before_lines,
           coalesce(sum(l.points) filter (where l.day < sh.day), 0) as before_points,
           count(*) filter (where l.day < sh.day and l.perfect) as before_perfect,
           count(*) filter (where l.day < sh.day and l.winner) as before_winners
    from lines l cross join shown sh
    group by l.user_id
  ), up_ranks as (
    select t.user_id,
           rank() over (order by t.up_points desc, t.up_perfect desc, t.up_winners desc) as rank
    from totals t where t.up_lines > 0
  ), before_ranks as (
    select t.user_id,
           rank() over (order by t.before_points desc, t.before_perfect desc,
                        t.before_winners desc) as rank
    from totals t where t.before_lines > 0
  ), tonight as (
    select t.user_id, t.day_points, t.day_perfect, t.day_winners,
           rank() over (order by t.day_points desc, t.day_perfect desc, t.day_winners desc)
             as rank
    from totals t where t.day_lines > 0
  )
  select sh.day, n.user_id, p.pseudo, p.bib_number, p.bib_color, c.name, n.day_points,
         n.day_perfect, n.day_winners, n.rank::int, (b.rank - u.rank)::int, p.outfit
  from tonight n
  cross join shown sh
  join profiles p on p.id = n.user_id
  left join clubs c on c.id = p.club_id
  left join up_ranks u on u.user_id = n.user_id
  left join before_ranks b on b.user_id = n.user_id
  order by n.rank, p.pseudo collate "fr-x-icu", n.user_id
$function$;
revoke execute on function evening_ranking(text[], date, boolean) from public, anon;
grant execute on function evening_ranking(text[], date, boolean) to authenticated;

drop function pentathlon_ranking(text, integer, integer);
create function pentathlon_ranking(p_slug text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS TABLE(line_no integer, rank integer, pseudo text, bib_number smallint, bib_color text, points integer, is_me boolean, players integer, outfit jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with ranked as (
    select t.user_id, t.points, p.pseudo, p.bib_number, p.bib_color, p.outfit,
           rank() over (order by t.points desc) as rank,
           row_number() over (order by t.points desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players
    from competitions c
    cross join lateral private.pentathlon_totals(c.id) t
    join profiles p on p.id = t.user_id
    where c.slug = p_slug and auth.uid() is not null and private.open_pentathlon(c.id)
      and pentathlon_lock_at(c.id) <= now()
      and exists (select 1 from bonus_questions q
                  where q.competition_id = c.id and q.correct_answers is not null)
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.points,
         r.user_id = auth.uid(), r.players::int, r.outfit
  from ranked r
  where (r.line_no > greatest(coalesce(p_offset, 0), 0)
         and r.line_no <= greatest(coalesce(p_offset, 0), 0)::bigint
                          + least(greatest(coalesce(p_limit, 50), 0), 100))
     or r.user_id = auth.uid()
  order by r.line_no
$function$;
revoke execute on function pentathlon_ranking(text, integer, integer) from public, anon;
grant execute on function pentathlon_ranking(text, integer, integer) to authenticated;

drop function national_team_ranking(text, uuid, integer, integer);
create function national_team_ranking(p_slug text, p_league uuid DEFAULT NULL::uuid, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS TABLE(line_no integer, rank integer, pseudo text, bib_number smallint, bib_color text, points integer, is_me boolean, players integer, player_id uuid, outfit jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_user uuid := auth.uid();
  v_from bigint := greatest(coalesce(p_offset, 0), 0);
begin
  if v_user is null or (p_league is not null and not is_league_member(p_league)) then
    raise exception 'only a member reads the ranking of a league' using errcode = '42501';
  end if;
  return query
  with game as materialized (
    select g.competition_id from private.ranked_national_team(p_slug) g
  ),
  excluded as materialized (
    select x.user_id from game g cross join lateral private.league_exclusions(g.competition_id) x
    where x.league_id = p_league
  ),
  ranked as (
    select t.user_id, t.points, p.pseudo, p.bib_number, p.bib_color, p.outfit,
           rank() over (order by t.points desc) as rank,
           row_number() over (order by t.points desc, p.pseudo collate "fr-x-icu", t.user_id)
             as line_no,
           count(*) over () as players
    from game g
    cross join lateral private.national_team_totals(g.competition_id) t
    join profiles p on p.id = t.user_id
    where p_league is null
       or (exists (select 1 from league_members m
                   where m.league_id = p_league and m.user_id = t.user_id)
           and not exists (select 1 from excluded x where x.user_id = t.user_id))
  )
  select r.line_no::int, r.rank::int, r.pseudo, r.bib_number, r.bib_color, r.points,
         r.user_id = v_user, r.players::int, case when p_league is not null then r.user_id end,
         r.outfit
  from ranked r
  where (r.line_no > v_from
         and r.line_no <= v_from + least(greatest(coalesce(p_limit, 50), 0), 1000))
     or r.user_id = v_user
  order by r.line_no;
end $function$;
revoke execute on function national_team_ranking(text, uuid, integer, integer) from public, anon;
grant execute on function national_team_ranking(text, uuid, integer, integer) to authenticated;

drop function frenchtrack_season(integer);
create function frenchtrack_season(p_year integer)
 RETURNS TABLE(event_id uuid, frenchtrack_points integer, user_id uuid, pseudo text, bib_number smallint, bib_color text, points integer, outfit jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return query
    select e.id, f.points, s.user_id, p.pseudo, p.bib_number, p.bib_color, s.points, p.outfit
    from frenchtrack_picks f
    join events e on e.id = f.event_id
    join competitions c on c.id = e.competition_id
    join score_events s on s.event_id = e.id and s.source = 'prediction'
    join profiles p on p.id = s.user_id
    where f.points is not null and e.lock_at <= now()
      and season_of((e.starts_at at time zone 'Europe/Paris')::date) = p_year
      and (not c.is_draft or is_admin())
      and not private.hidden_from_ranking(s.user_id, c.id)
    order by e.id, s.user_id;
end $function$;
revoke execute on function frenchtrack_season(integer) from public, anon;
grant execute on function frenchtrack_season(integer) to authenticated;

drop function league_feed(uuid, integer);
create function league_feed(p_league uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE(key text, kind text, happened_at timestamp with time zone, pseudo text, bib_number integer, bib_color text, other_pseudo text, competition_name text, discipline text, gender text, data jsonb, outfit jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select m.key, m.kind, m.happened_at, p.pseudo, p.bib_number::int, p.bib_color, o.pseudo, c.name,
         e.discipline, e.gender::text, trophy_moment_data(m.kind, m.data), p.outfit
  from league_moments m
  join profiles p on p.id = m.user_id
  left join profiles o on o.id = m.other_user_id
  left join competitions c on c.id = m.competition_id
  left join events e on e.id = m.event_id
  where m.league_id = p_league
    -- A blocked player disappears from the league for the others, their moments too.
    and (m.user_id = auth.uid() or not private.is_blocked(m.user_id))
  order by m.happened_at desc, m.key
  limit least(greatest(coalesce(p_limit, 100), 1), 200)
$function$;
revoke execute on function league_feed(uuid, integer) from public, anon;
grant execute on function league_feed(uuid, integer) to authenticated;

drop function league_feed_reactions(uuid);
create function league_feed_reactions(p_league uuid)
 RETURNS TABLE(id uuid, moment_key text, kind text, code text, pseudo text, bib_number integer, bib_color text, mine boolean, reported boolean, outfit jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select r.id, r.moment_key, r.kind, r.code, p.pseudo, p.bib_number::int, p.bib_color,
         r.user_id = auth.uid(),
         exists (select 1 from moment_reaction_reports rr
                 where rr.reaction_id = r.id and rr.user_id = auth.uid()),
         p.outfit
  from moment_reactions r
  join profiles p on p.id = r.user_id
  where r.league_id = p_league
  order by r.created_at, r.id
$function$;
revoke execute on function league_feed_reactions(uuid) from public, anon;
grant execute on function league_feed_reactions(uuid) to authenticated;

drop function game_moments(integer);
create function game_moments(p_limit integer DEFAULT 40)
 RETURNS TABLE(key text, kind text, day date, competition_name text, competition_slug text, event_slug text, discipline text, gender text, pseudo text, bib_number integer, bib_color text, other_pseudo text, club_name text, other_club_name text, animal text, data jsonb, is_me boolean, season integer, podium jsonb, outfit jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select x.key, x.kind, x.day, x.competition_name, x.competition_slug, x.event_slug,
         x.discipline, x.gender, x.pseudo, x.bib_number, x.bib_color, x.other_pseudo, x.club_name,
         x.other_club_name, x.animal,
         case when x.other_hidden then x.data - 'podium' - 'other_points' else x.data - 'podium' end, x.is_me, x.season, x.podium,
         x.outfit
  from (
    select g.key, g.kind, g.day, g.published_at, c.name as competition_name,
           c.slug as competition_slug, e.slug as event_slug, e.discipline,
           e.gender::text as gender, p.pseudo, p.bib_number::int as bib_number, p.bib_color,
           p.outfit,
           o.pseudo as other_pseudo, k.name as club_name, ok.name as other_club_name, g.animal,
           g.data, g.season,
           (g.other_user_id is not null and o.id is null)
             or (g.other_club_id is not null and ok.id is null) as other_hidden,
           case g.kind
             when 'club_leader' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_club' then exists (select 1 from profiles me
                                             where me.id = auth.uid() and me.club_id = g.club_id)
             when 'season_podium' then exists (
               select 1 from jsonb_array_elements(g.data -> 'podium') s
               where s ->> 'user_id' = auth.uid()::text)
             when 'rare_podium' then exists (
               select 1 from score_events s
               where s.user_id = auth.uid() and s.event_id = g.event_id
                 and s.source = 'prediction'
                 and s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]')
             else coalesce(g.user_id = auth.uid(), false)
           end as is_me,
           case when g.kind = 'season_podium' then (
             select coalesce(jsonb_agg(jsonb_build_object(
                      'pseudo', pp.pseudo, 'bib_number', pp.bib_number, 'bib_color', pp.bib_color,
                      'outfit', pp.outfit,
                      'points', (s.step ->> 'points')::numeric, 'rank', (s.step ->> 'rank')::int,
                      'is_me', pp.id = auth.uid()) order by s.ord), '[]')
             from jsonb_array_elements(g.data -> 'podium') with ordinality as s(step, ord)
             join profiles pp on pp.id = (s.step ->> 'user_id')::uuid and pp.blocked_at is null
                                and not private.excluded_from_general(pp.id, g.season, null))
           end as podium
    from game_moments g
    left join competitions c on c.id = g.competition_id
    left join events e on e.id = g.event_id
    left join profiles p on p.id = g.user_id
    left join profiles o on o.id = g.other_user_id and o.blocked_at is null
      and not private.excluded_from_general(o.id, g.season, c.ends_on)
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = o.id and a.animal = g.animal))
    left join clubs k on k.id = g.club_id
    left join clubs ok on ok.id = g.other_club_id and ok.validated
    where auth.uid() is not null
      and (g.competition_id is null or not c.is_draft)
      and (g.user_id is null
           or (p.blocked_at is null and not private.excluded_from_general(p.id, g.season, c.ends_on)))
      and (g.kind <> 'family_leader'
           or exists (select 1 from private.family_ranking_animals() a
                      where a.profile_id = g.user_id and a.animal = g.animal))
      and (g.club_id is null or k.validated)
  ) x
  where x.podium is null or jsonb_array_length(x.podium) > 0
  order by x.day desc, x.published_at desc, x.key
  limit least(greatest(coalesce(p_limit, 40), 1), 100)
$function$;
revoke execute on function game_moments(integer) from public, anon;
grant execute on function game_moments(integer) to authenticated;

create or replace function manager_feed(p_league uuid)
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
      join profiles hp on hp.id = f.home_id
      join profiles ap on ap.id = f.away_id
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

create or replace function national_team_of(p_slug text, p_league uuid, p_player uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or p_league is null or not is_league_member(p_league) then
    raise exception 'only a member reads the teams of a league' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'pseudo', u.pseudo, 'bib_number', u.bib_number, 'bib_color', u.bib_color,
      'outfit', u.outfit,
      'picks', (
        select jsonb_agg(private.national_team_athlete(a) order by p.picked_at, a.id)
        from national_team_picks p join athletes a on a.id = p.athlete_id
        where p.competition_id = g.competition_id and p.user_id = u.id))
    from private.open_national_team(p_slug) g
    join league_members m on m.league_id = p_league and m.user_id = p_player
    join profiles u on u.id = m.user_id
    where g.lock_at <= now() and u.blocked_at is null
      and exists (select 1 from national_team_picks p
                  where p.competition_id = g.competition_id and p.user_id = u.id));
end $function$;

create or replace function admin_league_counting(p_league uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not is_admin() then
    raise exception 'only an admin reads the members of a league' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', l.id,
      'owner_id', l.owner_id,
      'competitions', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug,
                                                                    'added_at', lc.added_at)), '[]')
                       from league_competitions lc join competitions c on c.id = lc.competition_id
                       where lc.league_id = l.id),
      'families', (select coalesce(jsonb_agg(jsonb_build_object('family', f.family,
                                                                'added_at', f.added_at)), '[]')
                   from league_families f where f.league_id = l.id),
      'members', (select coalesce(jsonb_agg(m.period || jsonb_build_object(
                           'pseudo', p.pseudo, 'bib_number', p.bib_number,
                           'bib_color', p.bib_color, 'outfit', p.outfit)), '[]')
                  from jsonb_array_elements(private.league_member_periods(l.id)) m(period)
                  join profiles p on p.id = (m.period ->> 'user_id')::uuid),
      'excluded', (select coalesce(jsonb_agg(to_jsonb(x)), '[]')
                   from league_ranking_exclusions(l.id) x),
      'jokers', (select coalesce(jsonb_agg(to_jsonb(j)), '[]') from league_joker_plays_of(l.id) j))
    from leagues l where l.id = p_league);
end $function$;

drop function search_manager_replacement(uuid, uuid, text);
create function search_manager_replacement(p_league uuid, p_leaving uuid, p_query text)
 RETURNS TABLE(pseudo text, bib_number integer, bib_color text, member boolean, outfit jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_query text := btrim(coalesce(p_query, ''));
begin
  if not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  if char_length(v_query) < 3 or char_length(v_query) > 24 then
    return;
  end if;
  if (select count(*) from manager_replacement_searches
      where user_id = auth.uid() and at > now() - interval '1 hour') >= 30 then
    raise exception 'too many searches, try again later' using errcode = 'FT078';
  end if;
  insert into manager_replacement_searches (user_id) values (auth.uid());
  return query
    select p.pseudo, p.bib_number::int, p.bib_color::text,
           exists (select 1 from manager_members mm
                   where mm.league_id = p_league and mm.user_id = p.id),
           p.outfit
    from profiles p
    where lower(p.pseudo) like
            replace(replace(replace(lower(v_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          escape '\'
      and p.blocked_at is null and p.id <> p_leaving
    order by lower(p.pseudo)
    limit 5;
end $function$;
revoke execute on function search_manager_replacement(uuid, uuid, text) from public, anon;
grant execute on function search_manager_replacement(uuid, uuid, text) to authenticated;

drop function manager_replacement_place(uuid, uuid);
create function manager_replacement_place(p_league uuid, p_leaving uuid)
 RETURNS TABLE(league_name text, leaving_pseudo text, leaving_bib_number integer, leaving_bib_color text, leaving_is_owner boolean, mercato_open boolean, rank integer, members integer, points integer, athletes integer, rounds_left integer, rounds_total integer, invitation_id uuid, invitee_pseudo text, invitee_bib_number integer, invitee_bib_color text, expires_at timestamp with time zone, takes_over_at timestamp with time zone, leaving_outfit jsonb, invitee_outfit jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not private.may_replace(p_league, p_leaving) then
    raise exception 'no right on this place' using errcode = '42501';
  end if;
  return query
    select l.name, p.pseudo, p.bib_number::int, p.bib_color::text, l.owner_id = p_leaving,
           l.mercato_opened_at is not null, n.rank, n.members, n.points, n.athletes,
           n.rounds_left, n.rounds_total, r.id, i.pseudo, i.bib_number::int, i.bib_color::text,
           r.expires_at, r.notice_until, p.outfit, i.outfit
    from manager_leagues l
    join profiles p on p.id = p_leaving
    cross join private.manager_replacement_numbers(p_league, p_leaving) n
    left join manager_replacements r on r.league_id = l.id and r.leaving_id = p_leaving
      and r.status = 'pending' and r.expires_at > now()
    left join profiles i on i.id = r.invitee_id
    where l.id = p_league;
end $function$;
revoke execute on function manager_replacement_place(uuid, uuid) from public, anon;
grant execute on function manager_replacement_place(uuid, uuid) to authenticated;

drop function my_manager_replacement_invitations();
create function my_manager_replacement_invitations()
 RETURNS TABLE(id uuid, league_id uuid, league_name text, leaving_pseudo text, leaving_bib_number integer, leaving_bib_color text, leaving_is_owner boolean, rank integer, members integer, points integer, athletes integer, rounds_left integer, rounds_total integer, expires_at timestamp with time zone, takes_over_at timestamp with time zone, leaving_outfit jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id, r.league_id, l.name, p.pseudo, p.bib_number::int, p.bib_color::text,
         l.owner_id = r.leaving_id, n.rank, n.members, n.points, n.athletes, n.rounds_left,
         n.rounds_total, r.expires_at, r.notice_until, p.outfit
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles p on p.id = r.leaving_id
  cross join private.manager_replacement_numbers(r.league_id, r.leaving_id) n
  where r.invitee_id = auth.uid() and r.status = 'pending' and r.expires_at > now()
  order by r.expires_at
$function$;
revoke execute on function my_manager_replacement_invitations() from public, anon;
grant execute on function my_manager_replacement_invitations() to authenticated;

drop function my_manager_replacement_notices();
create function my_manager_replacement_notices()
 RETURNS TABLE(id uuid, league_id uuid, league_name text, invitee_pseudo text, invitee_bib_number integer, invitee_bib_color text, notice_until timestamp with time zone, invitee_outfit jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.id, r.league_id, l.name, i.pseudo, i.bib_number::int, i.bib_color::text,
         r.notice_until, i.outfit
  from manager_replacements r
  join manager_leagues l on l.id = r.league_id
  join profiles i on i.id = r.invitee_id
  where r.leaving_id = auth.uid() and r.status = 'pending' and r.notice_until is not null
    and r.expires_at > now()
  order by r.notice_until
$function$;
revoke execute on function my_manager_replacement_notices() from public, anon;
grant execute on function my_manager_replacement_notices() to authenticated;
