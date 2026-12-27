-- pgTAP: the attacks of the v0.70 break check (#2512) the database pushes back: Manager round
-- durations (#2509), prices of an express evening (#2513), season prices (#2520) and participation
-- of a foreign athlete (#2519). What the tests of these issues already replay is not here; the two
-- connections of « Ma sélection » (#2525) are in national_team_publish_race.test.sql.
-- Rolled back at the end.
begin;
select plan(46);

-- Players 1 to 4 make a Manager league, 5 is the admin.
insert into auth.users (id, email)
select ('c2512000-0000-0000-0000-00000000000' || n)::uuid, 'casse70-' || n || '@example.test'
from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select ('c2512000-0000-0000-0000-00000000000' || n)::uuid, 'Casse70 ' || n, now(), n = 5
from generate_series(1, 5) n;

create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2512000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- Runs a request as the caller; its error code, « ok » without one.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
grant execute on function pg_temp.as_user(int), pg_temp.attempt(text) to authenticated, anon;

-- 1. Round durations --------------------------------------------------------------------------------
insert into competitions (slug, name, starts_on, ends_on)
select 'c2512-saison-' || n, 'Saison ' || n, current_date + 60 + 7 * n, current_date + 60 + 7 * n
from generate_series(1, 8) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'c2512-saison-%';
create temp table rounds_before as select rules -> 'rounds' as rounds from manager_rules;
grant select on rounds_before to authenticated;

create function pg_temp.save_rounds(p_rounds jsonb) returns text language sql as $$
  select format('select admin_set_manager_rules(jsonb_set((select rules from manager_rules), ''{rounds}'', %L),
                                                array(select c.slug from competitions c
                                                      join manager_competitions m on m.competition_id = c.id))',
                p_rounds)
$$;
create function pg_temp.set_mercato(p_mode text, p_first text, p_next text) returns text language sql as $$
  select format('select set_manager_mercato((select id from casse_league), null, %L, %s, %s)',
                p_mode, p_first, p_next)
$$;
grant execute on function pg_temp.save_rounds(jsonb), pg_temp.set_mercato(text, text, text) to authenticated;

set local role authenticated;
select pg_temp.as_user(5);
select is_empty($$
  select k, v, pg_temp.attempt(pg_temp.save_rounds(
           '{"firstHours": 24, "longRounds": 1, "nextHours": 24}'::jsonb || jsonb_build_object(k, v)))
  from unnest(array['firstHours', 'nextHours']) k,
       jsonb_array_elements('[0, -24, 7, 240, 24.5, "", "24", "vite", null, true, [24], {}]') v
  where pg_temp.attempt(pg_temp.save_rounds(
           '{"firstHours": 24, "longRounds": 1, "nextHours": 24}'::jsonb || jsonb_build_object(k, v)))
        <> '22023'$$,
  'an admin saves no round of zero, negative, 7, 240, decimal, empty or text hours by a direct call');
select is(pg_temp.attempt(pg_temp.save_rounds('null')), '22023', 'nor rounds left empty');
select is(pg_temp.attempt(pg_temp.save_rounds('[24, 1, 24]')), '22023', 'nor rounds as a list');
select is(pg_temp.attempt(pg_temp.save_rounds('{"firstHours": 24, "longRounds": 0, "nextHours": 24}')),
  '22023', 'nor a mercato without a first round');
select is((select rules -> 'rounds' from manager_rules), (select rounds from rounds_before),
  'the rules did not move');
select is(pg_temp.attempt($$update manager_rules set rules = '{}'$$), '42501',
  'not even an admin writes the rules in the table');
select pg_temp.as_user(1);
select is(pg_temp.attempt(pg_temp.save_rounds('{"firstHours": 6, "longRounds": 1, "nextHours": 6}')),
  '42501', 'a player does not set the general durations');

select create_manager_league('Ligue Casse70', false,
  array(select id from competitions where slug like 'c2512-saison-%'), 4);
reset role;
create temp table casse_league as select id from manager_leagues where name = 'Ligue Casse70';
grant select on casse_league to authenticated;
insert into manager_members (league_id, user_id)
select l.id, ('c2512000-0000-0000-0000-00000000000' || n)::uuid from casse_league l, generate_series(2, 4) n;
create function pg_temp.league_rounds() returns jsonb language sql security definer as $$
  select l.rules -> 'rounds' from public.manager_leagues l join casse_league using (id)
$$;
grant execute on function pg_temp.league_rounds() to authenticated;
-- As a league created before the change: two first rounds of 240 hours.
update manager_leagues set rules = jsonb_set(rules, '{rounds}',
  '{"firstHours": 240, "longRounds": 2, "nextHours": 36}') where id = (select id from casse_league);

set local role authenticated;
select is_empty($$
  select f, n from (values ('0', '24'), ('24', '0'), ('-24', '24'), ('7', '24'), ('24', '240'),
                           ('null', '24'), ('24', 'null')) v(f, n)
  where pg_temp.attempt(pg_temp.set_mercato('custom', f, n)) <> '22023'$$,
  'nor does a creator choose such rounds for their league');
select is(pg_temp.attempt(pg_temp.set_mercato('custom', '''vite''', '24')), '22P02', 'nor a text');
select is(pg_temp.attempt(pg_temp.set_mercato('Custom', '240', '240')), '22023', 'nor an unknown mode');
select is(pg_temp.league_rounds(), '{"firstHours": 240, "longRounds": 2, "nextHours": 36}'::jsonb,
  'the league keeps its rounds after every refusal');

select pg_temp.as_user(5);
select is(pg_temp.attempt(pg_temp.save_rounds('{"firstHours": 12, "longRounds": 1, "nextHours": 6}')),
  'ok', 'the admin changes the general durations');
select is(pg_temp.league_rounds(), '{"firstHours": 240, "longRounds": 2, "nextHours": 36}'::jsonb,
  'a league created before keeps its own');
select is(pg_temp.attempt(pg_temp.set_mercato('auto', 'null', 'null')), '42501',
  'the admin does not set the mercato of a league they did not create');
select pg_temp.as_user(1);
select is(pg_temp.attempt(pg_temp.set_mercato('custom', '72', '48')), 'ok', 'the creator goes custom');
select is(pg_temp.attempt(pg_temp.set_mercato('auto', '240', '240')), 'ok', 'then back to automatic');
select is(pg_temp.league_rounds(), '{"firstHours": 12, "longRounds": 1, "nextHours": 6}'::jsonb,
  'which takes the general durations, not those sent along');
select launch_manager_mercato((select id from casse_league));
select is((select ends_at from manager_round_progress((select id from casse_league))),
  now() + interval '12 hours', 'and the launch opens a first round of that length');
select is(pg_temp.attempt(pg_temp.set_mercato('custom', '6', '6')), 'FT015',
  'the durations no longer change once the mercato is open');
reset role;

-- 2. Prices of an express evening -------------------------------------------------------------------
insert into competitions (slug, name, starts_on, ends_on)
values ('c2512-express', 'Express Casse70', current_date + 10, current_date + 10);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'c2512-x' || t.n, t.discipline, 'F', now() + interval '10 days', now() + interval '10 days'
from competitions c, (values (1, '100 m'), (2, '1500 m'), (3, 'Saut en longueur')) t(n, discipline)
where c.slug = 'c2512-express';
insert into athletes (slug, name, country_code, gender)
select format('c2512-x%s-%s', e, n), format('Express Casse70 %s %s', e, n), 'FRA', 'F'
from generate_series(1, 3) e, generate_series(1, 6) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like e.slug || '-%'
where e.slug like 'c2512-x%';
-- The save of an evening, its first price replaced by `p_first`. Five athletes per event.
create function pg_temp.save_evening(p_first jsonb) returns text language sql stable as $$
  select format('select admin_save_express_evening((select id from evening), 30, 3, %L)',
    (select jsonb_agg(jsonb_build_object('event_id', e.id, 'prices',
       (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'price',
                 case when a.slug = 'c2512-x1-1' then p_first
                      else to_jsonb((array[15, 12, 10, 8, 5])[right(a.slug, 1)::int]) end) order by a.slug)
        from athletes a where a.slug like e.slug || '-%' and right(a.slug, 1)::int <= 5)) order by e.slug)
     from events e where e.slug like 'c2512-x%'))
$$;
grant execute on function pg_temp.save_evening(jsonb) to authenticated, anon;
create temp table evening (id uuid);
grant select, insert on evening to authenticated, anon;

set local role authenticated;
select pg_temp.as_user(5);
insert into evening select admin_create_express_evening('c2512-express');
select is(pg_temp.attempt(pg_temp.save_evening('15')), 'ok', 'the admin saves the suggested prices');
create temp table prices_before as select * from express_prices where evening_id = (select id from evening);
select is_empty($$
  select v from jsonb_array_elements('[0, -5, 101, 10000000000, 10.5, "vite", "", null, true, [15]]') v
  where pg_temp.attempt(pg_temp.save_evening(v)) not in ('23514', '23502', '22P02', '22003')$$,
  'no price out of 1 to 100, decimal, empty or text is saved by a direct call');
select set_eq($$select * from express_prices where evening_id = (select id from evening)$$,
  'select * from prices_before', 'and a refused save keeps every price of the draft');
select is(pg_temp.attempt($$update express_prices set price = 1$$), '42501',
  'not even an admin writes a price in the table');
select pg_temp.as_user(1);
select is(pg_temp.attempt(pg_temp.save_evening('1')), '42501', 'a player does not price an evening');
select is(pg_temp.attempt($$insert into express_prices select id, gen_random_uuid(), gen_random_uuid(), 1 from evening$$),
  '42501', 'nor by the table');
select is((select count(*)::int from express_evenings where id = (select id from evening)), 0,
  'and does not see the draft');
reset role;
set local role anon;
select is(pg_temp.attempt(pg_temp.save_evening('1')), '42501', 'nor does a visitor price it');
reset role;
set local role authenticated;
select pg_temp.as_user(5);
select admin_publish_express_evening((select id from evening));
select is(pg_temp.attempt(pg_temp.save_evening('14')), 'FT090', 'prices suggested again after the publication are refused');
reset role;
select is(pg_temp.attempt($$insert into express_prices select v.id, e.id, a.id, 1 from evening v, events e, athletes a
                            where e.slug = 'c2512-x1' and a.slug = 'c2512-x1-6'$$),
  'FT090', 'a sixth athlete is not added after it, even by the service key');
select set_eq($$select * from express_prices where evening_id = (select id from evening)$$,
  'select * from prices_before', 'the published prices stay');

-- 3. Season prices and participation ----------------------------------------------------------------
-- « elite »: a foreign athlete who ran one of the two France Élite of last season; « absent »: another
-- who ran none; « fr »: a French one; « dl »: one Diamond League.
insert into athletes (id, slug, name, country_code, gender)
select ('c2512000-0000-0000-0000-0000000000' || n)::uuid, 'c2512-' || s, 'Casse70 ' || s, c, 'F'
from (values ('a1', 'elite', 'BEL'), ('a2', 'absent', 'USA'), ('a3', 'fr', 'FRA'), ('a4', 'dl', 'KEN')) v(n, s, c);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select id, '100 m', true from athletes where slug in ('c2512-elite', 'c2512-absent', 'c2512-fr', 'c2512-dl');
create temp table last as select season_of(private.paris_today()) - 1 as season;
grant select on last to authenticated, anon;
insert into race_history_meetings (id, name, held_on, race_level, source_kind)
select ('c2512000-0000-0000-0000-0000000000' || n)::uuid, 'Casse70 ' || n, make_date(season, 6, day), lvl, 'results'
from last, (values ('e1', 1, 'france_elite'), ('e2', 2, 'france_elite'), ('e3', 3, 'diamond_league')) v(n, day, lvl);
insert into race_history_entries (meeting_id, athlete_id, event)
select ('c2512000-0000-0000-0000-0000000000' || m)::uuid, ('c2512000-0000-0000-0000-0000000000' || a)::uuid, '100m Women'
from (values ('e1', 'a1'), ('e1', 'a3'), ('e2', 'a3'), ('e3', 'a4')) v(m, a);

create function pg_temp.elite(p_slug text) returns text language sql as $$
  select p.races || '/' || p.scheduled
  from athletes a cross join lateral athlete_participation(a.id) p, last
  where a.slug = 'c2512-' || p_slug and p.season = last.season and p.race_level = 'france_elite'
$$;
create function pg_temp.price(p_slug text) returns int language sql as
  $$select manager_price from athletes where slug = 'c2512-' || p_slug$$;
create function pg_temp.prices(p_price jsonb) returns text language sql as $$
  select quote_literal(jsonb_agg(jsonb_build_object('athlete', id, 'price', p_price))) from athletes
  where slug in ('c2512-elite', 'c2512-absent', 'c2512-fr', 'c2512-dl')
$$;
create function pg_temp.set_count(p_id text, p_level text, p_count int) returns text language sql as $$
  select format('select admin_set_athlete_race_count(%L, %s, %L, %s)',
                'c2512000-0000-0000-0000-0000000000' || p_id, season, p_level, p_count) from last
$$;
grant execute on function pg_temp.elite(text), pg_temp.price(text), pg_temp.prices(jsonb),
  pg_temp.set_count(text, text, int) to authenticated, anon;

set local role authenticated;
select pg_temp.as_user(1);
select is(pg_temp.attempt('select admin_apply_manager_prices(' || pg_temp.prices('9') || ')'), '42501',
  'a player does not apply season prices');
select is(pg_temp.attempt('select admin_apply_proposed_prices(' || pg_temp.prices('9') || ')'), '42501',
  'nor the proposed ones');
select is(pg_temp.attempt(pg_temp.set_count('a3', 'championship', 1)), '42501',
  'nor makes an athlete eligible with a corrected count');

select pg_temp.as_user(5);
select is(pg_temp.elite('elite'), '1/1', 'a foreign athlete counts the France Élite they ran, not the one they missed');
select is(pg_temp.elite('absent'), null, 'a foreign athlete who ran none has no line for it');
select is(pg_temp.elite('fr'), '2/2', 'a French athlete counts both');
select is_empty($$
  select v from jsonb_array_elements('[0, -1, 10001, 9.5, "9", null]') v, unnest(array['manager', 'proposed']) f
  where pg_temp.attempt(format('select admin_apply_%s_prices(%s)', f, pg_temp.prices(v))) <> '22023'$$,
  'a season price out of its bounds is refused, for a skipped athlete too');
select is((select applied from admin_apply_proposed_prices((
  select jsonb_agg(jsonb_build_object('athlete', id, 'price', 9)) from athletes
  where slug in ('c2512-elite', 'c2512-absent', 'c2512-fr')))), 0,
  'the proposed prices skip the athletes with a France Élite only, foreign or French');
select is((select updated from admin_apply_manager_prices((
  select jsonb_agg(jsonb_build_object('athlete', id, 'price', 9)) || '[{"athlete": "c2512000-0000-0000-0000-0000000000ff", "price": 9}]'
  from athletes where slug in ('c2512-elite', 'c2512-absent', 'c2512-fr', 'c2512-dl')))), 1,
  'the suggested ones too, and an unknown athlete');
select is(array[pg_temp.price('elite'), pg_temp.price('absent'), pg_temp.price('fr'), pg_temp.price('dl')],
  array[null, null, null, 9], 'only the athlete of the Diamond League got a price');

-- The admin corrects counts on the athlete page.
select is(pg_temp.attempt(pg_temp.set_count('a1', 'france_elite', 0)), 'ok', 'the admin takes back the France Élite of the foreign athlete');
select is(pg_temp.elite('elite'), null, 'and its line goes, none is counted as missed');
select is(pg_temp.attempt(pg_temp.set_count('a4', 'diamond_league', 0)), 'ok', 'the admin takes back the Diamond League too');
select is((select updated from admin_apply_manager_prices(
    '[{"athlete": "c2512000-0000-0000-0000-0000000000a4", "price": 30}]')), 0,
  'that athlete is no longer eligible, whatever the caller sends');
select is(pg_temp.price('dl'), 9, 'and keeps the price they had');

-- A foreign athlete who becomes French.
reset role;
update athletes set country_code = 'FRA' where slug = 'c2512-absent';
select is(pg_temp.elite('absent'), '0/2', 'an athlete who becomes French has missed both France Élite');

select * from finish();
rollback;
