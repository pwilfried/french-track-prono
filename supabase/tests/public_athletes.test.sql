-- pgTAP (#1345): the Athletes view and the athlete page read by anyone. Only the athletes with a
-- Manager price and only the columns shown; filters, sorts and pages applied in the database; the
-- participation by race level of the reference season and by season on the page; the private rule
-- stays out of reach of the API. Rolled back at the end.
begin;
select plan(31);

-- Four sprinters of the 100 m (« Fictathl » isolates them from the seed) and one without a price.
insert into athletes (id, slug, name, country_code, gender, manager_price, birth_date) values
  ('dede1345-0000-0000-0000-0000000000a1', 'fictathl-una', 'Fictathl Una', 'FRA', 'F', 30, date '1995-01-01'),
  ('dede1345-0000-0000-0000-0000000000a2', 'fictathl-dos', 'Fictathl Dos', 'KEN', 'F', 12, null),
  ('dede1345-0000-0000-0000-0000000000a3', 'fictathl-tres', 'Fictathl Très', 'USA', 'M', 8, null),
  ('dede1345-0000-0000-0000-0000000000a4', 'fictathl-cuatro', 'Fictathl Cuatro', 'FRA', 'F', 20, null),
  ('dede1345-0000-0000-0000-0000000000a5', 'fictathl-sin', 'Fictathl Sin', 'FRA', 'F', null, null);
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('dede1345-0000-0000-0000-0000000000a1', '100 m', true),
  ('dede1345-0000-0000-0000-0000000000a2', '100 m', true),
  ('dede1345-0000-0000-0000-0000000000a3', '100 m', true),
  ('dede1345-0000-0000-0000-0000000000a4', 'Lancer du poids', true),
  ('dede1345-0000-0000-0000-0000000000a5', '100 m', true);
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date) values
  ('dede1345-0000-0000-0000-0000000000a1', '100 m', 'pr', '10.95', 10.95, date '2024-06-01'),
  ('dede1345-0000-0000-0000-0000000000a2', '100 m', 'pr', '10.80', 10.80, date '2024-06-01'),
  ('dede1345-0000-0000-0000-0000000000a2', '100 m', 'sb', '10.99', 10.99, null);

-- Two meetings of the reference season with the 100 m of women on the programme: Una ran both,
-- Dos only the Diamond League one.
insert into race_history_meetings (id, name, held_on, race_level, source_kind) values
  ('dede1345-0000-0000-0000-0000000000e1', 'Meeting fictif DL',
   make_date(private.reference_season(), 6, 1), 'diamond_league', 'results'),
  ('dede1345-0000-0000-0000-0000000000e2', 'Meeting fictif Gold',
   make_date(private.reference_season(), 6, 15), 'tour_gold', 'results');
insert into race_history_entries (meeting_id, athlete_id, event) values
  ('dede1345-0000-0000-0000-0000000000e1', 'dede1345-0000-0000-0000-0000000000a1', '100m Women'),
  ('dede1345-0000-0000-0000-0000000000e2', 'dede1345-0000-0000-0000-0000000000a1', '100m Women'),
  ('dede1345-0000-0000-0000-0000000000e1', 'dede1345-0000-0000-0000-0000000000a2', '100m Women');

create temp table ref as select private.reference_season() as yr;
grant select on ref to anon, authenticated;

set local role anon;

select ok(
  pg_get_function_result('athlete_list(text, text[], text, boolean, text, boolean, int, text, int, int)'::regprocedure)
    !~* 'birth|wikidata|condition|adjust',
  'the list gives only the columns shown: no birth date, Wikidata state, condition or correction');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, null, null, false, null, 'price', 20, 0)$$,
  $$values ('Fictathl Una'::text), ('Fictathl Cuatro'), ('Fictathl Dos'), ('Fictathl Très')$$,
  'a visitor reads the athletes with a price, most expensive first; one without a price is left out');
select is(
  (select total from athlete_list('fictathl', null, null, null, null, false, null, 'price', 2, 0) limit 1),
  4::bigint, 'a page counts every athlete that matches');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, null, null, false, null, 'price', 2, 2)$$,
  $$values ('Fictathl Dos'::text), ('Fictathl Très')$$,
  'the next page starts where the first one ended');
select results_eq(
  $$select name from athlete_list('FICTATHL TRES', null, null, null, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictathl Très'::text)$$,
  'the name is found without its case nor its accents');
select results_eq(
  $$select name from athlete_list('fictathl', null, 'M', null, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictathl Très'::text)$$, 'the sex filter keeps the men');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, true, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictathl Cuatro'::text), ('Fictathl Una')$$, 'the country filter keeps France');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, false, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictathl Dos'::text), ('Fictathl Très')$$, 'or the other countries');
select results_eq(
  $$select name from athlete_list('fictathl', '{throws}', null, null, null, false, null, 'name', 20, 0)$$,
  $$values ('Fictathl Cuatro'::text)$$, 'the family filter reads the main discipline');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, null, null, false, 12, 'name', 20, 0)$$,
  $$values ('Fictathl Dos'::text), ('Fictathl Très')$$, 'the price filter keeps the cheaper ones');
select results_eq(
  $$select name, races, scheduled from athlete_list('fictathl', null, null, null, null, false, null, 'participation', 20, 0)$$,
  $$values ('Fictathl Una'::text, 2, 2), ('Fictathl Dos', 1, 2), ('Fictathl Cuatro', 0, 0), ('Fictathl Très', 0, 0)$$,
  'participation: races of the reference season over the competitions where the event was on the programme, unknown last');
select results_eq(
  $$select name, races, scheduled from athlete_list('fictathl', null, null, null, 'tour_gold', false, null, 'participation', 20, 0)$$,
  $$values ('Fictathl Una'::text, 1, 1)$$,
  'a race level keeps those who ran it and reads the participation of that level');
select results_eq(
  $$select name from athlete_list('fictathl', null, null, null, null, true, null, 'name', 20, 0)$$,
  $$values ('Fictathl Dos'::text), ('Fictathl Una')$$, 'regular: a participation of 50 % or more');
select results_eq(
  $$select name, pb, sb from athlete_list('fictathl', null, null, null, null, false, null, 'pb', 20, 0)$$,
  $$values ('Fictathl Dos'::text, '10.80'::text, '10.99'::text), ('Fictathl Una', '10.95', null),
           ('Fictathl Très', null, null), ('Fictathl Cuatro', null, null)$$,
  'by record: the best time first, no mark last (grouped by discipline)');
select throws_ok(
  $$select * from athlete_list(null, null, null, null, null, false, null, 'age', 20, 0)$$,
  '22023', null, 'an unknown sort is refused');
select throws_ok(
  $$select * from athlete_list(null, null, null, null, null, false, null, 'name', 500, 0)$$,
  '22023', null, 'a page of more than 100 athletes is refused');
select throws_ok(
  $$select * from athlete_list(repeat('a', 41), null, null, null, null, false, null, 'name', 20, 0)$$,
  '22023', null, 'a search of more than 40 characters is refused');
-- Break check v0.55 (#1496): a visitor calling the API directly.
select throws_ok(
  $$select * from athlete_list(null, null, null, null, null, false, null, 'name', 20, -1)$$,
  '22023', null, 'a negative offset is refused');
select throws_ok(
  $$select * from athlete_list(null, null, null, null, 'other', false, null, 'name', 20, 0)$$,
  '22023', null, 'the level other, which does not count, is refused');
select throws_ok(
  $$select * from athlete_list(null, null, 'X', null, null, false, null, 'name', 20, 0)$$,
  '22023', null, 'an unknown sex is refused');
select throws_ok(
  $$select * from athlete_list(null, null, null, null, null, false, 0, 'name', 20, 0)$$,
  '22023', null, 'a price filter out of 1 to 10 000 is refused');
select throws_ok(
  $$select * from athlete_list(null, array_fill('sprint'::text, array[10]), null, null, null, false, null, 'name', 20, 0)$$,
  '22023', null, 'more than 9 families are refused');
select is(
  (select count(*)::int from athlete_list('fictathl%', null, null, null, null, false, null, 'name', 20, 0)),
  0, 'a search with % is read literally, not as a pattern');
select is((select count(*)::int from athlete_participation(null)), 0,
  'the participation of every athlete at once is out of reach');
select throws_ok($$select * from athlete_race_counts('dede1345-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'a visitor cannot read the race counts with the corrections');
select throws_ok($$select * from race_history_entries$$,
  '42501', null, 'a visitor cannot read the meetings of the past');

select results_eq(
  $$select race_level, races, scheduled from athlete_participation('dede1345-0000-0000-0000-0000000000a2')
    where season = (select yr from ref)$$,
  $$values ('diamond_league'::text, 1, 1), ('tour_gold', 0, 1)$$,
  'the athlete page reads the participation by level of a season');
select ok(
  pg_get_function_result('athlete_participation(uuid)'::regprocedure) !~* 'birth|adjust',
  'the participation of the page gives only the counts');
select is((select count(*)::int from athlete_game_season()), 1,
  'a visitor reads the current season and the games played');
select throws_ok($$select * from private.athlete_participation_levels(null)$$,
  '42501', null, 'the private rule is out of reach of a visitor');

reset role;
set local role authenticated;
select throws_ok($$select private.reference_season()$$,
  '42501', null, 'and of a player');

select * from finish();
rollback;
