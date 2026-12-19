-- French Track Manager (#1265, decisions of Prince of 29 Nov. and 19 Dec. 2026): the suggested
-- price follows the level (a capped curve of the World Athletics points) and the participation
-- (races ÷ classed competitions where the athlete's event was on the programme). The rule itself
-- is in src/domain/manager-price.ts; the database gives the participation and applies the prices.

-- The curve and the participation replace the grid, in the rules and in every league's copy.
update manager_rules
set rules = jsonb_set(rules, '{pricing}', ((rules -> 'pricing') - 'grid') || '{
  "curve": {"a": 2, "b": 111.6, "cap": 45},
  "participation": {"minFactor": 0.4, "maxFactor": 1.2, "fullRate": 0.5, "unknownFactor": 0.8,
                    "lastSeasonWeight": 0.67}
}'::jsonb)
where rules ? 'pricing' and not rules -> 'pricing' ? 'curve';
update manager_leagues l
set rules = jsonb_set(l.rules, '{pricing}', r.rules -> 'pricing')
from manager_rules r
where l.rules ? 'pricing' and not l.rules -> 'pricing' ? 'curve' and r.rules ? 'pricing';

-- One more kind of line in the Historique: the suggested prices applied at once.
alter table admin_actions drop constraint admin_actions_action_check;
alter table admin_actions add constraint admin_actions_action_check
  check (action in ('set_start_list', 'set_results', 'run_scoring', 'set_tolerance', 'edit_athlete',
                    'edit_competition', 'set_odds', 'set_rule', 'moderate_league',
                    'moderate_player', 'create_discipline', 'moderate_club', 'set_manager_rules',
                    'set_performances', 'run_manager_scoring', 'lock_event', 'reopen_event',
                    'set_season_cutover', 'review_suggestion', 'set_joker', 'publish_competition',
                    'set_race_history', 'apply_manager_prices',
                    -- Security events.
                    'admin_sign_in', 'add_admin', 'remove_admin', 'search_email',
                    'export_personal_data'));

-- The participation of an athlete by season: the races counted as athlete_race_counts does (all
-- levels but 'other', the admin's correction included, never below zero), and the classed
-- competitions of the season where their event was on the programme. A meeting of the past has
-- the event on its programme when an athlete of that main discipline and sex ran it; a competition
-- of the game (published, current season only, as for the races) when it has an event of that
-- discipline and sex. One athlete, or every athlete when p_athlete is null. Admins only.
create function admin_athlete_participation(p_athlete uuid)
returns table (athlete_id uuid, season int, races int, scheduled int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the participation' using errcode = '42501';
  end if;
  return query
  with target as (
    select a.id, a.gender::text as sex, ad.discipline
    from athletes a
    join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    where p_athlete is null or a.id = p_athlete
  ), this_season as (
    select season_of(private.paris_today()) as yr
  ), programme as (
    select distinct season_of(m.held_on) as yr, m.id as competition, ad.discipline,
           a.gender::text as sex
    from race_history_meetings m
    join race_history_entries e on e.meeting_id = m.id
    join athletes a on a.id = e.athlete_id
    join athlete_disciplines ad on ad.athlete_id = a.id and ad.is_primary
    where m.race_level <> 'other'
    union
    select distinct season_of(c.ends_on), c.id, ev.discipline, ev.gender::text
    from competitions c
    join events ev on ev.competition_id = c.id
    cross join this_season s
    where c.race_level <> 'other' and not c.is_draft and season_of(c.ends_on) = s.yr
  ), on_programme as (
    select yr, discipline, sex, count(distinct competition)::int as n
    from programme group by yr, discipline, sex
  ), counted as (
    select e.athlete_id as athlete, season_of(m.held_on) as yr, m.race_level as lvl,
           count(distinct m.id)::int as n
    from race_history_entries e
    join race_history_meetings m on m.id = e.meeting_id
    where m.race_level <> 'other' and e.athlete_id in (select id from target)
    group by 1, 2, 3
    union all
    select ca.athlete_id, season_of(c.ends_on), c.race_level, count(*)::int
    from competition_athletes ca
    join competitions c on c.id = ca.competition_id
    cross join this_season s
    where c.race_level <> 'other' and not c.is_draft and season_of(c.ends_on) = s.yr
      and ca.athlete_id in (select id from target)
    group by 1, 2, 3
    union all
    select j.athlete_id, j.season, j.race_level, j.delta
    from athlete_race_adjustments j
    where j.athlete_id in (select id from target)
  ), by_level as (
    select athlete, yr, greatest(0, sum(n))::int as n from counted group by athlete, yr, lvl
  ), ran as (
    select athlete, yr, sum(n)::int as n from by_level group by athlete, yr
  ), seasons as (
    select athlete, yr from ran
    union
    select t.id, p.yr from target t
    join on_programme p on p.discipline = t.discipline and p.sex = t.sex
  )
  select t.id, k.yr, coalesce(r.n, 0), coalesce(p.n, 0)
  from target t
  join seasons k on k.athlete = t.id
  left join ran r on r.athlete = t.id and r.yr = k.yr
  left join on_programme p on p.discipline = t.discipline and p.sex = t.sex and p.yr = k.yr
  order by t.id, k.yr desc;
end $$;
revoke execute on function admin_athlete_participation(uuid) from public, anon;
grant execute on function admin_athlete_participation(uuid) to authenticated;

-- The current season, and how many classed competitions of the game (published, level other than
-- 'other') are over in it: from 3, the price reads the participation of the current season.
create function admin_manager_pricing_season()
returns table (current_season int, games_played int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'only an admin reads the pricing season' using errcode = '42501';
  end if;
  return query
  select season_of(private.paris_today()),
         (select count(*)::int from competitions c
          where c.race_level <> 'other' and not c.is_draft
            and season_of(c.ends_on) = season_of(private.paris_today())
            and c.ends_on < private.paris_today());
end $$;
revoke execute on function admin_manager_pricing_season() from public, anon;
grant execute on function admin_manager_pricing_season() to authenticated;

-- Applies the suggested prices at once (#1265): p_prices is [{athlete, price}], whole prices from
-- 1 to 10 000. An athlete bought in a Manager league still running keeps their price: a league
-- runs while one of its competitions is not over, or while it has none yet. One line in the
-- Historique lists the prices applied. Returns how many athletes changed and how many were kept.
create function admin_apply_manager_prices(p_prices jsonb)
returns table (updated int, frozen int)
language plpgsql security definer set search_path = public as $$
declare
  v_applied jsonb;
  v_frozen int;
begin
  if not is_admin() then
    raise exception 'only an admin applies the prices' using errcode = '42501';
  end if;
  if jsonb_typeof(p_prices) is distinct from 'array'
     or jsonb_array_length(p_prices) > 20000
     or exists (select 1 from jsonb_array_elements(p_prices) x
                where jsonb_typeof(x) <> 'object'
                   or jsonb_typeof(x -> 'athlete') is distinct from 'string'
                   or jsonb_typeof(x -> 'price') is distinct from 'number'
                   or (x ->> 'price')::numeric not between 1 and 10000
                   or (x ->> 'price')::numeric <> trunc((x ->> 'price')::numeric)) then
    raise exception 'invalid prices' using errcode = '22023';
  end if;

  with wanted as (
    select distinct on ((x ->> 'athlete')::uuid)
           (x ->> 'athlete')::uuid as athlete, (x ->> 'price')::int as price
    from jsonb_array_elements(p_prices) x
  ), kept as (
    select distinct w.athlete_id as athlete
    from manager_awards w
    join manager_leagues l on l.id = w.league_id
    where cardinality(l.competition_ids) = 0
       or exists (select 1 from competitions c
                  where c.id = any (l.competition_ids) and c.ends_on >= private.paris_today())
  ), changed as (
    update athletes a set manager_price = w.price
    from wanted w
    where a.id = w.athlete and a.manager_price is distinct from w.price
      and not exists (select 1 from kept k where k.athlete = w.athlete)
    returning a.id, a.manager_price
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('athlete', id, 'price', manager_price)),
                          '[]'::jsonb) from changed),
         (select count(*)::int from wanted w
          join kept k on k.athlete = w.athlete
          join athletes a on a.id = w.athlete
          where a.manager_price is distinct from w.price)
  into v_applied, v_frozen;

  perform private.log_admin_action('apply_manager_prices', null, v_applied);
  return query select jsonb_array_length(v_applied), v_frozen;
end $$;
revoke execute on function admin_apply_manager_prices(jsonb) from public, anon;
grant execute on function admin_apply_manager_prices(jsonb) to authenticated;
