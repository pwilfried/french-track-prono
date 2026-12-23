-- pgTAP (#1951): the athlete page reads the current season and the three before it, never an older
-- one; anyone reads it, quickly; the general rules lose the weight of the last season, the leagues
-- keep their frozen copy. Rolled back at the end.
begin;
select plan(8);

insert into athletes (id, slug, name, country_code, gender, manager_price) values
  ('dede1951-0000-0000-0000-0000000000a1', 'fictquatre-una', 'Fictquatre Una', 'FRA', 'F', 20);
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('dede1951-0000-0000-0000-0000000000a1', '100 m', true);

-- One Diamond League meeting run three seasons ago, one four seasons ago.
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('dede1951-0000-0000-0000-0000000000e1', 'Meeting fictif moins trois',
   make_date(season_of(private.paris_today()) - 3, 6, 1), 'diamond_league', 'results'),
  ('dede1951-0000-0000-0000-0000000000e2', 'Meeting fictif moins quatre',
   make_date(season_of(private.paris_today()) - 4, 6, 1), 'diamond_league', 'results');
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('dede1951-0000-0000-0000-0000000000e1', 'dede1951-0000-0000-0000-0000000000a1', '100m Women'),
  ('dede1951-0000-0000-0000-0000000000e2', 'dede1951-0000-0000-0000-0000000000a1', '100m Women');

create temp table now_season as select season_of(private.paris_today()) as yr;
grant select on now_season to anon, authenticated;

-- How long a call takes, run with the rights of the caller.
create function pg_temp.participation_ms(p_athlete uuid) returns numeric
language plpgsql as $$
declare
  v_start timestamptz := clock_timestamp();
begin
  perform count(*) from athlete_participation(p_athlete);
  return extract(epoch from clock_timestamp() - v_start) * 1000;
end $$;

select ok(not (select rules #> '{pricing,participation}' ? 'lastSeasonWeight' from manager_rules),
  'the general rules have no weight of the last season any more');
select ok((select rules #> '{pricing,participation}' ? 'unknownFactor' from manager_rules),
  'the other participation settings stay');

set local role anon;

select results_eq(
  $$select races, scheduled from athlete_participation('dede1951-0000-0000-0000-0000000000a1')
    where season = (select yr - 3 from now_season) and race_level = 'diamond_league'$$,
  $$values (1, 1)$$,
  'a visitor reads the season three before the current one');
select is(
  (select count(*)::int from athlete_participation('dede1951-0000-0000-0000-0000000000a1')
   where season < (select yr - 3 from now_season)),
  0, 'never a season older than the three before the current one');
select is(
  (select count(*)::int from athlete_participation('dede1951-0000-0000-0000-0000000000a1')
   where season > (select yr from now_season)),
  0, 'nor a season after the current one');
select is((select count(*)::int from athlete_participation(null)), 0,
  'the participation of every athlete at once stays out of reach');
select cmp_ok(pg_temp.participation_ms('dede1951-0000-0000-0000-0000000000a1'), '<', 3000::numeric,
  'a visitor reads the four seasons in under 3 s');

reset role;
select ok(
  has_function_privilege('anon', 'athlete_participation(uuid)', 'execute')
    and has_function_privilege('authenticated', 'athlete_participation(uuid)', 'execute')
    and not has_function_privilege('public', 'athlete_participation(uuid)', 'execute'),
  'the rights are unchanged: anon and players, not public');

select * from finish();
rollback;
