-- pgTAP (#2183): a pasted start list creates its new athletes and saves the start list in one call,
-- through the checks of admin_create_athletes; a refusal anywhere leaves no new athlete.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('d2183000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2183000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2183000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2183000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2183000-0000-0000-0000-000000000002';
insert into athletes (slug, name, country_code, gender)
values ('inventee-deja-la', 'Inventée Déjà-Là', 'FRA', 'F'),
       ('petr-ivanov', 'Пётр Иванов', 'RUS', 'M');

-- An open event of its own; its first athlete of the seed is in the result.
create temp table fixture as
with c as (select id from competitions limit 1),
e as (
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
  select c.id, 'start-list-import-test', '100 m', 'F', now() + interval '2 days',
         now() + interval '1 day'
  from c returning id
)
select e.id as event_id,
       array(select id from athletes where slug not in ('inventee-deja-la', 'petr-ivanov') order by id limit 2)
         as athletes
from e;
grant select on fixture to authenticated;
insert into entries (event_id, athlete_id)
select event_id, athletes[1] from fixture;
insert into results (event_id, athlete_id, rank)
select event_id, athletes[1], 1 from fixture;

-- The start list lines: the athlete of the result, then the new athletes by their index.
create function lines(p_new int[]) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('athlete_id', athletes[1], 'season_best', '10.90'))
         || coalesce((select jsonb_agg(jsonb_build_object('new', i, 'season_best', ''))
                      from unnest(p_new) i), '[]')
  from fixture
$$;
grant execute on function lines(int[]) to authenticated;

set local role authenticated;

select ok(not has_function_privilege('anon', 'admin_import_start_list(uuid, jsonb, jsonb, uuid[])',
  'execute'), 'a visitor cannot import a start list');

select set_config('request.jwt.claims',
  '{"sub":"d2183000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    '[{"index":0,"name":"Nouvelle Coureuse","country":"FRA","slug":"nouvelle-coureuse"}]')$$,
  '42501', null, 'a player cannot import a start list');

select set_config('request.jwt.claims',
  '{"sub":"d2183000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    '[{"index":0,"name":"Nouvelle Coureuse","country":"FRA","slug":"nouvelle-coureuse"}]')$$,
  '42501', null, 'an admin without the second factor cannot import a start list');

select set_config('request.jwt.claims',
  '{"sub":"d2183000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select lives_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0,1}'),
    '[{"index":0,"name":"Nouvelle Coureuse","country":"fra","slug":"nouvelle-coureuse"},
      {"index":1,"name":"Autre Coureuse","country":"BEL","slug":"autre-coureuse"}]')$$,
  'an admin imports a start list with two new athletes');
select is(
  (select array_agg(a.slug::text order by a.slug) from entries en
   join athletes a on a.id = en.athlete_id
   where en.event_id = (select event_id from fixture) and a.slug like '%-coureuse'),
  array['autre-coureuse', 'nouvelle-coureuse'], 'the new athletes are on the start list');
select is(
  (select gender::text from athletes where slug = 'nouvelle-coureuse'), 'F',
  'a new athlete takes the gender of the event');
select is(
  (select count(*)::int from admin_actions
   where action = 'edit_athlete' and payload ->> 'source' = 'start_list'),
  1, 'the athletes created go to the Historique in one line');

select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    jsonb_build_array(jsonb_build_object('index', 0, 'name', repeat('a', 121),
                                         'country', 'FRA', 'slug', 'long')))$$,
  '22023', null, 'a name over 120 characters is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    '[{"index":0,"name":"<script>x</script>","country":"FRA","slug":"script-x-script"}]')$$,
  '22023', null, 'a name with angle brackets is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    '[{"index":0,"name":"Иван Петров","country":"RUS","slug":""}]')$$,
  '22023', null, 'a name without Latin letters is refused as invalid, never as a duplicate');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0}'),
    '[{"index":0,"name":"INVENTEE deja la","country":"FRA","slug":"inventee-deja-la"}]')$$,
  '23505', null, 'a name already in the catalogue is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{0,1}'),
    '[{"index":0,"name":"Jumelle Inventée","country":"FRA","slug":"jumelle-inventee"},
      {"index":1,"name":"Jumelle Inventee","country":"FRA","slug":"jumelle-inventee"}]')$$,
  '23505', null, 'the same new name twice in one paste is refused');
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture), lines('{1}'),
    '[{"index":0,"name":"Sans Ligne","country":"FRA","slug":"sans-ligne"}]')$$,
  '22023', null, 'a new athlete with no start list line is refused');

-- The athlete of the result left out: set_start_list refuses after the athletes are created.
select throws_ok(
  $$select admin_import_start_list((select event_id from fixture),
    jsonb_build_array(jsonb_build_object('new', 0, 'season_best', '')),
    '[{"index":0,"name":"Perdue Inventée","country":"FRA","slug":"perdue-inventee"}]')$$,
  '23503', null, 'a start list that removes an athlete of the result is refused');
select is((select count(*)::int from athletes where slug = 'perdue-inventee'), 0,
  'a refused start list leaves no new athlete');

select is(
  (select count(*)::int from athletes
   where slug in ('long', 'script-x-script', 'jumelle-inventee', 'sans-ligne')
      or name = 'Иван Петров'),
  0, 'nothing is written by a refused paste');

-- The same check in admin_create_athletes itself: a name without Latin letters, while the
-- catalogue already holds another one, is invalid (both reduce to an empty key), not a duplicate.
select throws_ok(
  $$select admin_create_athletes(
    '[{"index":0,"name":"Ἀθηνᾶ Νίκη","country":"GRE","gender":"F","slug":"athina-niki"}]')$$,
  '22023', null, 'a name whose normalized form is empty is refused as invalid');

select * from finish();
rollback;
