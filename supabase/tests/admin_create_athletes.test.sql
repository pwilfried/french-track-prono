-- pgTAP (#1914): an admin creates athletes in a batch, bounded, without duplicates; a player cannot.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('abababab-0000-0000-0000-000000000011', 'player@example.test'),
  ('abababab-0000-0000-0000-000000000012', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('abababab-0000-0000-0000-000000000011', 'Joueur', now()),
  ('abababab-0000-0000-0000-000000000012', 'Admin', now());
update profiles set is_admin = true where id = 'abababab-0000-0000-0000-000000000012';
insert into athletes (slug, name, country_code, gender, birth_date)
values ('ines-existante', 'Inès Existante', 'FRA', 'F', '2000-05-05');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000011","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Nouvelle Inventée","country":"FRA","gender":"F","slug":"nouvelle-inventee"}]')$$,
  '42501', null, 'a player cannot create athletes');

select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000012","role":"authenticated","aal":"aal2"}', true);
select is(jsonb_array_length(admin_create_athletes(
  '[{"index":3,"name":"Nouvelle Inventée","country":"fra","gender":"F","slug":"nouvelle-inventee","birth_date":"2001-02-03"},
    {"index":4,"name":"Nouveau Inventé","country":"BEL","gender":"M","slug":"nouvelle-inventee"}]')), 2,
  'an admin creates a batch');
select is((select country_code::text from athletes where slug = 'nouvelle-inventee-2'), 'BEL',
  'a taken slug gets a number');
select is((select count(*)::int from admin_actions where payload ->> 'source' = 'meeting_import'), 1,
  'the batch goes to the Historique');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"INES existante","country":"FRA","gender":"F","slug":"ines-bis"}]')$$,
  '23505', null, 'a name already in the catalogue is refused');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Autre Inventée","country":"FR","gender":"F","slug":"autre"}]')$$,
  '22023', null, 'a country that is not three capitals is refused');
select throws_ok(
  $$select admin_create_athletes((select jsonb_agg(jsonb_build_object('index', i, 'name', 'Nom Numero' || i, 'country', 'FRA', 'gender', 'M', 'slug', 'nom-' || i)) from generate_series(1, 101) i))$$,
  '22023', null, 'more than 100 at once is refused');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"<b>x</b> Evil","country":"FRA","gender":"M","slug":"evil"}]')$$,
  '22023', null, 'a name with angle brackets is refused');
select throws_ok(
  $$select admin_create_athletes(jsonb_build_array(jsonb_build_object('index', 0, 'name', 'Nom' || chr(7) || ' Ctrl', 'country', 'FRA', 'gender', 'M', 'slug', 'ctrl')))$$,
  '22023', null, 'a name with a control character is refused');
select is((select count(*)::int from athletes where slug like 'nom-%'), 0,
  'nothing is written by a refused batch');

select * from finish();
rollback;
