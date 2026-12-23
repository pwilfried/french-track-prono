-- French Track Manager (#2099, decision of the owner of 22 Dec. 2026): three families by default
-- (sprint and hurdles, middle and long distance, field events — jumps and throws together, `field`),
-- or four as before (jumps and throws apart). `lineup.families` says which (3 or 4); rules saved
-- before have none and keep four. Two places per family, 1 to 3; the starters are families ×
-- places, computed. A league keeps the rules it was created with, families included: only the
-- general rules change here. Same rules as src/domain/manager-rules.ts (managerFamilies,
-- managerFamilyOf, inManagerFamily, isPlayableManagerRules).

-- The families of a league, in stadium order.
create function private.manager_league_families(p_league uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select case when (select l.rules #>> '{lineup,families}' from manager_leagues l
                    where l.id = p_league) = '3'
              then array['sprint', 'distance', 'field']
              else array['sprint', 'distance', 'jumps', 'throws'] end
$$;
revoke execute on function private.manager_league_families(uuid) from public, anon, authenticated;

-- The Manager family of a discipline family in a league: jumps and throws are `field` when the
-- league plays with three families. Null for relays (managerFamilyOf).
create function private.manager_family(p_family text, p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when private.manager_family(p_family) in ('jumps', 'throws')
         and 'field' = any (private.manager_league_families(p_league)) then 'field'
    else private.manager_family(p_family)
  end
$$;
revoke execute on function private.manager_family(text, uuid) from public, anon, authenticated;

-- Whether a discipline family belongs to the family of a quota, whatever the league
-- (inManagerFamily): a jumper and a thrower both count in `field`.
create function private.manager_in_family(p_quota_family text, p_family text) returns boolean
language sql immutable set search_path = public as $$
  select private.manager_family(p_family) = p_quota_family
      or (p_quota_family = 'field' and private.manager_family(p_family) in ('jumps', 'throws'))
$$;
revoke execute on function private.manager_in_family(text, text) from public, anon, authenticated;

-- The Manager family of an athlete in a league, by their primary discipline.
create function private.manager_athlete_family(p_athlete uuid, p_league uuid) returns text
language sql stable security definer set search_path = public as $$
  select private.manager_family(d.family, p_league)
  from athlete_disciplines ad
  join disciplines d on d.name = ad.discipline
  where ad.athlete_id = p_athlete and ad.is_primary
$$;
revoke execute on function private.manager_athlete_family(uuid, uuid)
  from public, anon, authenticated;

-- Whether the lineup of rules can be played (isPlayableManagerRules): 3 or 4 families (none: 4),
-- 1 to 3 places per family, the starters are families × places, a bench of zero or more, starters
-- and bench within the minimum team, one quota per family whose minimum covers its places.
create function private.manager_playable_lineup(p_rules jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare
  v_lineup jsonb := p_rules -> 'lineup';
  v_count text := coalesce(v_lineup ->> 'families', '4');
  v_families text[];
  v_per int;
  v_max int;
  v_bench int;
  v_size int;
begin
  if jsonb_typeof(v_lineup) is distinct from 'object' or v_count not in ('3', '4')
     or jsonb_typeof(v_lineup -> 'perFamily') is distinct from 'number'
     or jsonb_typeof(v_lineup -> 'max') is distinct from 'number'
     or jsonb_typeof(v_lineup -> 'bench') is distinct from 'number'
     or jsonb_typeof(p_rules -> 'minTeamSize') is distinct from 'number'
     or jsonb_typeof(p_rules -> 'quotas') is distinct from 'array' then
    return false;
  end if;
  v_families := case v_count when '3' then array['sprint', 'distance', 'field']
                             else array['sprint', 'distance', 'jumps', 'throws'] end;
  v_per := (v_lineup ->> 'perFamily')::numeric;
  v_max := (v_lineup ->> 'max')::numeric;
  v_bench := (v_lineup ->> 'bench')::numeric;
  v_size := (p_rules ->> 'minTeamSize')::numeric;
  return v_per between 1 and 3
     and (v_lineup ->> 'perFamily')::numeric = v_per
     and (v_lineup ->> 'max')::numeric = v_max
     and (v_lineup ->> 'bench')::numeric = v_bench
     and v_max = v_per * cardinality(v_families)
     and v_bench >= 0
     and v_max + v_bench <= v_size
     and jsonb_array_length(p_rules -> 'quotas') = cardinality(v_families)
     and (select count(distinct q ->> 'family')
          from jsonb_array_elements(p_rules -> 'quotas') q
          where q ->> 'family' = any (v_families)) = cardinality(v_families)
     and not exists (
       select 1 from jsonb_array_elements(p_rules -> 'quotas') q
       where jsonb_typeof(q -> 'min') is distinct from 'number'
          or jsonb_typeof(q -> 'minPerSex') is distinct from 'number'
          or greatest((q ->> 'min')::numeric, 2 * (q ->> 'minPerSex')::numeric) < v_per);
end $$;
revoke execute on function private.manager_playable_lineup(jsonb) from public, anon, authenticated;

-- The new defaults, computed on the catalogue of 22 Dec. 2026 (the admin adjusts them): budget
-- 500, 16 athletes at least, three families of at least 4 athletes, 1 of each sex, 5 of a sex at
-- most; six starters and four substitutes. Rounds, bonuses, pricing and season stay.
update manager_rules
set rules = rules || '{
  "budget": 500,
  "minTeamSize": 16,
  "quotas": [
    {"family": "sprint", "min": 4, "minPerSex": 1, "maxPerSex": 5},
    {"family": "distance", "min": 4, "minPerSex": 1, "maxPerSex": 5},
    {"family": "field", "min": 4, "minPerSex": 1, "maxPerSex": 5}
  ],
  "lineup": {"max": 6, "perFamily": 2, "bench": 4, "families": 3}
}'::jsonb,
    updated_at = now();

-- As in #427; the stadium holds `lineup.perFamily` places for each family of the league.
create or replace function private.manager_lineup_problem(
  p_league uuid, p_user uuid, p_competition uuid, p_chosen uuid[]
) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_per_family int := coalesce(
    (select (rules #>> '{lineup,perFamily}')::numeric::int from manager_leagues where id = p_league),
    0);
  v_fill int;
  v_overflow int;
begin
  if exists (select 1 from unnest(p_chosen) c(id)
             where c.id is null
                or not exists (select 1 from private.manager_team(p_league, p_user) t
                               where t.athlete_id = c.id)) then
    return 'not_in_team';
  end if;
  if cardinality(p_chosen) <> (select count(distinct c.id) from unnest(p_chosen) c(id)) then
    return 'twice';
  end if;
  if exists (select 1 from unnest(p_chosen) c(id)
             where not private.manager_entered(p_competition, c.id)) then
    return 'absent';
  end if;
  if exists (select 1 from private.manager_team(p_league, p_user) t
             where t.athlete_id = any(p_chosen) and private.manager_family(t.family, p_league) is null) then
    return 'does_not_fit';
  end if;

  -- Per family: the athletes of the team entered, the athletes chosen.
  with team as (
    select private.manager_family(t.family, p_league) as family,
           private.manager_entered(p_competition, t.athlete_id) as entered,
           t.athlete_id = any(p_chosen) as chosen
    from private.manager_team(p_league, p_user) t
  ), per_family as (
    select (select count(*) from team t where t.family = f.family and t.entered) as entered,
           (select count(*) from team t where t.family = f.family and t.chosen) as chosen
    from unnest(private.manager_league_families(p_league)) f(family)
  )
  select coalesce(sum(least(entered, v_per_family)), 0),
         coalesce(sum(greatest(0, chosen - v_per_family)), 0)
  into v_fill, v_overflow
  from per_family;

  if v_overflow > 0 then
    return 'does_not_fit';
  end if;
  -- Every place the team can fill is filled.
  if cardinality(p_chosen) < v_fill then
    return 'incomplete';
  end if;
  return null;
end $$;

-- As in #1030; an athlete counts in the quota of their family, `field` taking jumps and throws.
create or replace function private.check_manager_teams(p_league uuid) returns void
language sql security definer set search_path = public as $$
  update manager_members m
  set team_compliant = not exists (
    select 1
    from manager_leagues l
    cross join jsonb_array_elements(l.rules -> 'quotas') q
    cross join lateral (
      select count(*) as total,
             count(*) filter (where t.sex = 'F') as women,
             count(*) filter (where t.sex = 'M') as men
      from private.manager_team(p_league, m.user_id) t
      where private.manager_in_family(q ->> 'family', t.family)
    ) c
    where l.id = p_league
      and (c.total < (q ->> 'min')::numeric::int
           or least(c.women, c.men) < (q ->> 'minPerSex')::numeric::int))
  where m.league_id = p_league
$$;

create or replace function private.manager_quota_counts(p_league uuid, p_user uuid)
returns table (family text, min int, min_per_sex int, max_per_sex int, women int, men int)
language sql stable security definer set search_path = public as $$
  select q ->> 'family', (q ->> 'min')::numeric::int, (q ->> 'minPerSex')::numeric::int,
         (q ->> 'maxPerSex')::numeric::int,
         (count(t.athlete_id) filter (where t.sex = 'F'))::int,
         (count(t.athlete_id) filter (where t.sex = 'M'))::int
  from manager_leagues l
  cross join jsonb_array_elements(l.rules -> 'quotas') q
  left join private.manager_team(p_league, p_user) t
    on private.manager_in_family(q ->> 'family', t.family)
  where l.id = p_league
  group by 1, 2, 3, 4
$$;

-- As in #1165: a free athlete fills the quota of their family, `field` taking jumps and throws.
create or replace function private.manager_complement_candidates(p_league uuid, p_user uuid)
returns table (athlete_id uuid, price int, sex_gap boolean, family_gap boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.manager_price,
         (case a.gender when 'F' then c.women else c.men end) < c.min_per_sex,
         c.women + c.men < c.min
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  join private.manager_quota_counts(p_league, p_user) c
    on private.manager_in_family(c.family, d.family)
  where a.manager_price is not null and a.kind = 'athlete' and a.gender in ('F', 'M')
    and not exists (select 1 from manager_awards w
                    where w.league_id = p_league and w.athlete_id = a.id)
    and (case a.gender when 'F' then c.women else c.men end) < c.max_per_sex
$$;

-- As in #1032, #1036, #1249: the families of the league decide who may replace whom.
create or replace function private.manager_sheet_problem(
  p_league uuid, p_user uuid, p_competition uuid, p_sheet jsonb
) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  v_uuid constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_starters jsonb := coalesce(p_sheet -> 'starters', '[]');
  v_bench jsonb := coalesce(p_sheet -> 'bench', '[]');
  v_bench_size int := coalesce(
    (select (rules #>> '{lineup,bench}')::numeric::int from manager_leagues where id = p_league),
    0);
  v_ids uuid[];
  v_problem text;
begin
  -- The shape: two arrays of objects naming an athlete by id, a discipline by name, a
  -- substitute by id and a threshold by a number.
  if jsonb_typeof(coalesce(p_sheet, '{}')) <> 'object' or jsonb_typeof(v_starters) <> 'array'
     or jsonb_typeof(v_bench) <> 'array' then
    return 'not_in_team';
  end if;
  if exists (select 1 from (select x from jsonb_array_elements(v_starters) x
                            union all select x from jsonb_array_elements(v_bench) x) e(x)
             where jsonb_typeof(x) <> 'object'
                or coalesce(x ->> 'athlete', '') !~ v_uuid) then
    return 'not_in_team';
  end if;
  if exists (select 1 from (select x from jsonb_array_elements(v_starters) x
                            union all select x from jsonb_array_elements(v_bench) x) e(x)
             where jsonb_typeof(x -> 'discipline') not in ('string', 'null')) then
    return 'discipline_not_entered';
  end if;
  if exists (select 1 from jsonb_array_elements(v_starters) x
             where jsonb_typeof(x -> 'substitute') not in ('string', 'null')
                or (jsonb_typeof(x -> 'substitute') = 'string' and x ->> 'substitute' !~ v_uuid)) then
    return 'substitute_not_on_bench';
  end if;
  if exists (select 1 from jsonb_array_elements(v_starters) x
             where jsonb_typeof(x -> 'threshold') not in ('number', 'null')) then
    return 'implausible_threshold';
  end if;

  -- The athletes: of the team, each once on the sheet, entered.
  v_ids := array(select (x ->> 'athlete')::uuid from jsonb_array_elements(v_starters) x)
        || array(select (x ->> 'athlete')::uuid from jsonb_array_elements(v_bench) x);
  v_problem := private.manager_lineup_problem(p_league, p_user, p_competition, v_ids);
  if v_problem in ('not_in_team', 'twice', 'absent') then
    return v_problem;
  end if;
  if jsonb_array_length(v_bench) > v_bench_size then
    return 'bench_full';
  end if;
  if exists (select 1 from jsonb_array_elements(v_bench) x
             join private.manager_team(p_league, p_user) t on t.athlete_id = (x ->> 'athlete')::uuid
             where private.manager_family(t.family, p_league) is null) then
    return 'does_not_fit';
  end if;
  -- The starters fill the places.
  v_problem := private.manager_lineup_problem(
    p_league, p_user, p_competition,
    array(select (x ->> 'athlete')::uuid from jsonb_array_elements(v_starters) x));
  if v_problem is not null then
    return v_problem;
  end if;

  -- Disciplines, substitutes and thresholds.
  if exists (select 1 from private.manager_sheet_rows(p_competition, p_sheet)
             where discipline is null) then
    return 'discipline_not_entered';
  end if;
  if exists (select 1 from private.manager_sheet_rows(p_competition, p_sheet) s
             where s.substitute_id is not null
               and not exists (select 1 from jsonb_array_elements(v_bench) b
                               where (b ->> 'athlete')::uuid = s.substitute_id)) then
    return 'substitute_not_on_bench';
  end if;
  if exists (select 1 from private.manager_sheet_rows(p_competition, p_sheet) s
             join private.manager_team(p_league, p_user) ts on ts.athlete_id = s.athlete_id
             join private.manager_team(p_league, p_user) tb on tb.athlete_id = s.substitute_id
             where private.manager_family(ts.family, p_league)
                   is distinct from private.manager_family(tb.family, p_league)) then
    return 'substitute_other_family';
  end if;
  if (select count(substitute_id) <> count(distinct substitute_id)
      from private.manager_sheet_rows(p_competition, p_sheet)) then
    return 'substitute_twice';
  end if;
  if exists (select 1 from private.manager_sheet_rows(p_competition, p_sheet)
             where threshold is not null and substitute_id is null) then
    return 'threshold_without_substitute';
  end if;
  if exists (select 1 from private.manager_sheet_rows(p_competition, p_sheet) s
             cross join lateral discipline_mark_range(s.discipline, s.family, s.unit) r
             where s.threshold is not null and not (s.threshold between r.lo and r.hi)) then
    return 'implausible_threshold';
  end if;
  return null;
end $$;

create or replace function private.manager_scoring_lineup(
  p_league uuid, p_competition uuid, p_user uuid
) returns jsonb
language sql stable security definer set search_path = public as $$
  with lineup as (
    select ml.athlete_ids from manager_lineups ml
    where ml.league_id = p_league and ml.competition_id = p_competition and ml.user_id = p_user
  ), team as (
    select * from private.manager_team(p_league, p_user)
  ), entries as (
    select * from manager_lineup_entries e
    where e.league_id = p_league and e.competition_id = p_competition and e.user_id = p_user
  ), starters as (
    select a.n, a.id as athlete_id,
           coalesce(e.discipline, o.discipline) as discipline, e.substitute_id, e.threshold
    from lineup l
    cross join lateral unnest(l.athlete_ids) with ordinality as a(id, n)
    left join entries e on e.athlete_id = a.id and e.role = 'starter'
    left join lateral (select d.discipline
                       from private.manager_discipline_options(p_competition, a.id) d
                       where d.rank = 1) o on true
  ), bench as (
    select e.slot as n, e.athlete_id, e.discipline from entries e where e.role = 'substitute'
  )
  select jsonb_build_object(
    'starters', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', s.athlete_id,
               'family', coalesce(private.manager_family(t.family, p_league), private.manager_family(d.family, p_league)),
               'discipline', s.discipline, 'substitute_id', s.substitute_id,
               'threshold', s.threshold) order by s.n)
      from starters s
      left join team t on t.athlete_id = s.athlete_id
      left join disciplines d on d.name = s.discipline), '[]'::jsonb),
    'bench', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', b.athlete_id,
               'family', coalesce(private.manager_family(t.family, p_league), private.manager_family(d.family, p_league)),
               'discipline', b.discipline) order by b.n)
      from bench b
      left join team t on t.athlete_id = b.athlete_id
      left join disciplines d on d.name = b.discipline), '[]'::jsonb))
  where exists (select 1 from lineup)
$$;

create or replace function private.manager_carried_rows(
  p_league uuid, p_user uuid, p_from uuid, p_to uuid
) returns table (athlete_id uuid, role text, slot int, was text, discipline text, family text,
                 substitute_id uuid, threshold numeric)
language sql stable security definer set search_path = public as $$
  select e.athlete_id, e.role, e.slot, e.discipline,
         case when t.athlete_id is not null and private.manager_entered(p_to, e.athlete_id) then
           coalesce(
             (select o.discipline from private.manager_discipline_options(p_to, e.athlete_id) o
              where o.discipline = e.discipline),
             (select o.discipline from private.manager_discipline_options(p_to, e.athlete_id) o
              where o.rank = 1))
         end,
         private.manager_family(t.family, p_league), e.substitute_id, e.threshold
  from manager_lineup_entries e
  left join private.manager_team(p_league, p_user) t on t.athlete_id = e.athlete_id
  where e.league_id = p_league and e.competition_id = p_from and e.user_id = p_user
$$;

create or replace function coach_manager_lineup(p_league uuid, p_competition uuid, p_out uuid, p_in uuid,
                                     p_discipline text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_out_family text;
  v_out_discipline text;
  v_in_family text;
  v_discipline text;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  if now() < private.manager_lineup_lock(p_competition)
     or not exists (select 1 from manager_joker_plays
                    where league_id = p_league and user_id = v_uid
                      and competition_id = p_competition and kind = 'coaching'
                      and coached_at is null) then
    raise exception 'no coaching to use on this matchday' using errcode = 'FT051';
  end if;
  select private.manager_family(t.family, p_league) into v_out_family
  from private.manager_team(p_league, v_uid) t
  join manager_lineups l on l.league_id = p_league and l.competition_id = p_competition
                        and l.user_id = v_uid and t.athlete_id = any (l.athlete_ids)
  where t.athlete_id = p_out;
  select private.manager_family(t.family, p_league) into v_in_family
  from private.manager_team(p_league, v_uid) t where t.athlete_id = p_in;
  if v_out_family is null or v_in_family is distinct from v_out_family
     or private.manager_on_sheet(p_league, p_competition, v_uid, p_in) then
    raise exception 'this change does not fit the coaching' using errcode = 'FT050';
  end if;
  select coalesce(
    (select e.discipline from manager_lineup_entries e
     where e.league_id = p_league and e.competition_id = p_competition and e.user_id = v_uid
       and e.athlete_id = p_out and e.role = 'starter'),
    (select o.discipline from private.manager_discipline_options(p_competition, p_out) o
     where o.rank = 1)) into v_out_discipline;
  select o.discipline into v_discipline
  from private.manager_discipline_options(p_competition, p_in) o
  where o.discipline = coalesce(p_discipline, o.discipline)
  order by o.rank limit 1;
  if v_discipline is null then
    raise exception 'the athlete cannot count in this discipline' using errcode = 'FT050';
  end if;
  if private.manager_athlete_start(p_competition, p_out, v_out_discipline) <= now()
     or private.manager_athlete_start(p_competition, p_in, v_discipline) <= now() then
    raise exception 'the event has started' using errcode = 'FT051';
  end if;
  update manager_joker_plays
  set athlete_id = p_in, discipline = v_discipline, replaced_id = p_out, coached_at = now()
  where league_id = p_league and user_id = v_uid and competition_id = p_competition
    and kind = 'coaching';
end $$;

create or replace function manager_scout_report(p_league uuid, p_competition uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_opponent uuid;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  select d.opponent_id into v_opponent
  from private.manager_duel_side(p_league, p_competition, v_uid) d;
  if v_opponent is null
     or not exists (select 1 from manager_joker_plays
                    where league_id = p_league and user_id = v_uid
                      and competition_id = p_competition and kind = 'scout') then
    raise exception 'no scout on this head-to-head' using errcode = 'FT045';
  end if;
  return jsonb_build_object(
    'starters', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', a.id, 'name', a.name,
               'family', coalesce(private.manager_family(d.family, p_league), private.manager_family(t.family, p_league)))
             order by u.n)
      from manager_lineups l
      cross join lateral unnest(l.athlete_ids) with ordinality as u(athlete_id, n)
      join athletes a on a.id = u.athlete_id
      left join manager_lineup_entries e
        on e.league_id = l.league_id and e.competition_id = l.competition_id
       and e.user_id = l.user_id and e.athlete_id = u.athlete_id and e.role = 'starter'
      left join disciplines d on d.name = e.discipline
      left join private.manager_team(p_league, v_opponent) t on t.athlete_id = u.athlete_id
      where l.league_id = p_league and l.competition_id = p_competition
        and l.user_id = v_opponent), '[]'::jsonb),
    'captain', exists (select 1 from manager_joker_plays
                       where league_id = p_league and user_id = v_opponent
                         and competition_id = p_competition and kind = 'captain'));
end $$;

create or replace function sign_manager_express_transfer(p_league uuid, p_out uuid, p_in uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_rules jsonb;
  v_closed timestamptz;
  v_paid int;
  v_price int;
  v_round int;
  v_compliant boolean;
begin
  if v_uid is null or not is_manager_member(p_league) then
    raise exception 'not a participant of this league' using errcode = '42501';
  end if;
  -- A double click or a second tab waits here, then finds the card played.
  perform 1 from manager_members where league_id = p_league and user_id = v_uid for update;
  if not exists (select 1 from manager_league_jokers
                 where league_id = p_league and kind = 'express_transfer')
     or exists (select 1 from manager_express_transfers
                where league_id = p_league and user_id = v_uid) then
    raise exception 'this joker is not in the hand' using errcode = 'FT045';
  end if;
  select rules, mercato_closed_at into v_rules, v_closed from manager_leagues where id = p_league;
  if v_closed is null or private.manager_duel_running(p_league) then
    raise exception 'no transfer now' using errcode = 'FT058';
  end if;
  select amount into v_paid from manager_awards
  where league_id = p_league and user_id = v_uid and athlete_id = p_out;
  if v_paid is null then
    raise exception 'the athlete let go is not in the team' using errcode = 'FT050';
  end if;
  -- As the catalogue: an athlete with a price, of a Manager family by their primary discipline.
  select a.manager_price into v_price
  from athletes a
  join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
  join disciplines d on d.name = ad.discipline
  where a.id = p_in and a.manager_price is not null and a.kind = 'athlete'
    and a.gender in ('F', 'M') and private.manager_family(d.family, p_league) is not null;
  if v_price is null then
    raise exception 'the athlete signed is not in the catalogue' using errcode = 'FT050';
  end if;
  if exists (select 1 from manager_awards where league_id = p_league and athlete_id = p_in) then
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end if;
  if private.manager_spent(p_league, v_uid) - v_paid + v_price
     > (v_rules ->> 'budget')::numeric::int then
    raise exception 'over the budget' using errcode = 'FT059';
  end if;

  v_compliant := private.manager_team_compliant(p_league, v_uid);
  select max(round) into v_round from manager_rounds where league_id = p_league;
  delete from manager_awards where league_id = p_league and athlete_id = p_out;
  begin
    insert into manager_awards (league_id, athlete_id, user_id, amount, round)
    values (p_league, p_in, v_uid, v_price, v_round);
  exception when unique_violation then
    -- Signed by someone else in the meantime.
    raise exception 'the athlete is not free' using errcode = 'FT060';
  end;
  -- A compliant team stays so; a team already short keeps its composition (same family and sex).
  if (v_compliant and not private.manager_team_compliant(p_league, v_uid))
     or (not v_compliant
         and (private.manager_athlete_family(p_out, p_league) is distinct from
                private.manager_athlete_family(p_in, p_league)
              or (select gender from athletes where id = p_out)
                 is distinct from (select gender from athletes where id = p_in))) then
    raise exception 'team not compliant' using errcode = 'FT053';
  end if;
  insert into manager_express_transfers (league_id, user_id, out_id, in_id, out_amount, in_amount)
  values (p_league, v_uid, p_out, p_in, v_paid, v_price);

  -- The athlete let go leaves the lineups still open, and the cards aimed at them there go back
  -- to the hand.
  update manager_lineup_entries set substitute_id = null
  where league_id = p_league and user_id = v_uid and substitute_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_lineup_entries
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and now() < private.manager_lineup_lock(competition_id);
  update manager_lineups set athlete_ids = array_remove(athlete_ids, p_out)
  where league_id = p_league and user_id = v_uid and p_out = any (athlete_ids)
    and now() < private.manager_lineup_lock(competition_id);
  delete from manager_joker_plays
  where league_id = p_league and user_id = v_uid and athlete_id = p_out
    and kind in ('captain', 'extended_bench', 'personal_best')
    and now() < private.manager_lineup_lock(competition_id);
end $$;

drop function private.manager_athlete_family(uuid);

create or replace function admin_manager_scoring_sheet(p_competition text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_id uuid;
  v_venue text;
begin
  if not is_admin() then
    raise exception 'only an admin can score the Manager' using errcode = '42501';
  end if;
  select id, venue into v_id, v_venue from competitions where slug = p_competition;
  if v_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'competition_id', v_id,
    'lock_at', private.manager_lineup_lock(v_id),
    'indoor', v_venue = 'indoor',
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'league_id', m.league_id, 'user_id', m.user_id,
               'bonuses', coalesce(l.rules -> 'bonuses', '{}'::jsonb),
               'tables_divisor', coalesce((l.rules ->> 'tablesDivisor')::numeric::int, 10),
               'lineup', private.manager_scoring_lineup(l.id, v_id, m.user_id),
               'joker', (
                 select jsonb_build_object(
                          'kind', jp.kind, 'athlete_id', jp.athlete_id,
                          'family', coalesce(private.manager_family(t.family, m.league_id),
                                             private.manager_family(d.family, m.league_id)),
                          'discipline', jp.discipline, 'replaced_id', jp.replaced_id,
                          'record', case when jp.record_value is not null then
                            jsonb_build_object('value', jp.record_value,
                                               'unit', coalesce(d.unit, 'time')) end)
                 from manager_joker_plays jp
                 left join private.manager_team(l.id, m.user_id) t on t.athlete_id = jp.athlete_id
                 left join disciplines d on d.name = jp.discipline
                 where jp.league_id = l.id and jp.user_id = m.user_id
                   and jp.competition_id = v_id))
             order by m.league_id, m.user_id)
      from manager_leagues l
      join manager_members m on m.league_id = l.id
      where v_id = any (l.competition_ids) and l.mercato_closed_at is not null), '[]'::jsonb),
    'duels', coalesce((
      select jsonb_agg(jsonb_build_object('league_id', f.league_id, 'home_id', f.home_id,
                                          'away_id', f.away_id)
                       order by f.league_id, f.home_id)
      from manager_matchdays md
      join manager_fixtures f on f.league_id = md.league_id and f.round = md.round
      where md.competition_id = v_id and not md.bonus), '[]'::jsonb),
    'performances', coalesce((
      select jsonb_agg(jsonb_build_object(
               'athlete_id', p.athlete_id, 'discipline', e.discipline, 'gender', e.gender,
               'unit', coalesce(d.unit, 'time'), 'round', e.round, 'status', p.status,
               'place', p.place, 'mark', p.mark, 'records', to_jsonb(p.records))
             order by p.event_id, p.athlete_id)
      from event_performances p
      join events e on e.id = p.event_id
      left join disciplines d on d.name = e.discipline
      where e.competition_id = v_id), '[]'::jsonb));
end $$;

-- The admin cannot save a lineup that cannot be played, even by calling the database (#2099).
create or replace function admin_set_manager_rules(p_rules jsonb, p_competition_slugs text[])
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_wanted int := coalesce((select count(distinct s) from unnest(p_competition_slugs) s), 0);
  v_before jsonb;
begin
  if not is_admin() then
    raise exception 'only an admin sets the Manager rules' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rules) is distinct from 'object'
     or jsonb_typeof(p_rules -> 'budget') is distinct from 'number'
     or (p_rules ->> 'budget')::numeric <= 0 then
    raise exception 'invalid Manager rules' using errcode = '22023';
  end if;
  if p_rules ? 'lineup' and not private.manager_playable_lineup(p_rules) then
    raise exception 'invalid Manager rules' using errcode = '22023';
  end if;
  if (select count(*) from competitions where slug = any(p_competition_slugs)) <> v_wanted then
    raise exception 'unknown competition' using errcode = 'P0002';
  end if;
  select jsonb_build_object('rules', r.rules, 'competitions',
           coalesce((select jsonb_agg(c.slug order by c.slug) from manager_competitions mc
                     join competitions c on c.id = mc.competition_id), '[]'))
    into v_before
  from manager_rules r where r.id;
  update manager_rules set rules = p_rules, updated_at = now() where id;
  delete from manager_competitions where true;
  insert into manager_competitions (competition_id)
  select id from competitions where slug = any(p_competition_slugs);
  perform private.log_admin_change('set_manager_rules', null,
    jsonb_build_object('rules', p_rules, 'competitions', to_jsonb(p_competition_slugs)),
    v_before,
    jsonb_build_object('rules', p_rules, 'competitions',
      coalesce((select jsonb_agg(distinct s order by s) from unnest(p_competition_slugs) s), '[]')),
    false);
end $$;
