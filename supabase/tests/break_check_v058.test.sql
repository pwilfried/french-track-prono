-- pgTAP (#1966): break check of v0.58 (create and import athletes). A visitor, a player or an
-- admin without their second factor goes around the back-office: the functions the milestone added
-- (create athletes, name variants, safe links, proposed prices, club ranking minimum, predictions
-- count) and direct writes into its new tables. Then an admin's trapped batch: invisible
-- characters, the same batch sent twice, a twin inside the batch, malformed items. Every attack is
-- refused and a refused batch writes nothing. Rolled back at the end.
begin;
select plan(22);

insert into auth.users (id, email) values
  ('b5b80000-0000-0000-0000-000000000001', 'break58-player@example.test'),
  ('b5b80000-0000-0000-0000-000000000002', 'break58-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b5b80000-0000-0000-0000-000000000001', 'Casseur', now()),
  ('b5b80000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'b5b80000-0000-0000-0000-000000000002';

-- One invented athlete already in the catalogue.
insert into athletes (id, slug, name, country_code, gender) values
  ('b5b80000-aaaa-0000-0000-000000000001', 'fictbreak-heloise', 'Héloïse Fictbreak', 'FRA', 'F');

-- 1. A visitor: no function of the milestone is callable.
select ok(not has_function_privilege('anon', 'admin_create_athletes(jsonb, text)', 'execute')
          and not has_function_privilege('anon', 'admin_add_athlete_name_variants(jsonb)', 'execute')
          and not has_function_privilege('anon', 'admin_link_safe_wikidata(jsonb)', 'execute')
          and not has_function_privilege('anon', 'admin_undo_safe_wikidata_links(uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_apply_proposed_prices(jsonb)', 'execute')
          and not has_function_privilege('anon', 'admin_undo_proposed_prices(uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_set_club_min_players(int)', 'execute')
          and not has_function_privilege('anon', 'admin_event_prediction_count(uuid)', 'execute'),
  'a visitor cannot call the functions of the milestone');

-- 2. A visitor reads the name variants, writes the club minimum.
set local role anon;
select throws_ok($$select count(*) from athlete_name_variants$$, '42501', null,
  'a visitor cannot read the name variants');
select throws_ok($$update club_ranking_settings set min_players = 2 where id$$, '42501', null,
  'a visitor cannot change the club ranking minimum');
reset role;

-- 3. A player goes straight to the tables.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b80000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$insert into athlete_name_variants (athlete_id, name)
    values ('b5b80000-aaaa-0000-0000-000000000001', 'Heloise Fictbrek')$$,
  '42501', null, 'a player cannot write a name variant');
select throws_ok(
  $$insert into athletes (slug, name, country_code, gender) values ('fictbreak-new', 'Fict New', 'FRA', 'M')$$,
  '42501', null, 'a player cannot write an athlete straight into the table');
select throws_ok($$update club_ranking_settings set min_players = 2 where id$$, '42501', null,
  'a player cannot change the club ranking minimum');
select throws_ok($$select admin_set_club_min_players(2)$$, '42501', null,
  'a player cannot set the club ranking minimum');

-- 4. An admin without their second factor.
select set_config('request.jwt.claims',
  '{"sub":"b5b80000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Fict Sansfacteur","country":"FRA","gender":"F","slug":"fict-sansfacteur"}]')$$,
  '42501', null, 'an admin without the second factor cannot create athletes');
select throws_ok(
  $$select admin_add_athlete_name_variants('[{"athlete":"b5b80000-aaaa-0000-0000-000000000001","name":"Heloise Fictbrek"}]')$$,
  '42501', null, 'an admin without the second factor cannot add a variant');
select throws_ok($$select admin_set_club_min_players(2)$$, '42501', null,
  'an admin without the second factor cannot set the club ranking minimum');

-- 5. The admin, with a trapped batch.
select set_config('request.jwt.claims',
  '{"sub":"b5b80000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_create_athletes(jsonb_build_array(jsonb_build_object('index', 0,
    'name', 'Hélo' || chr(8203) || 'ïse Fictbreak', 'country', 'FRA', 'gender', 'F', 'slug', 'heloise-fictbreak')))$$,
  '23505', null, 'a zero-width space does not make a second athlete');
select throws_ok(
  $$select admin_create_athletes(jsonb_build_array(jsonb_build_object('index', 0,
    'name', 'Héloïse Fict' || chr(173) || 'break', 'country', 'FRA', 'gender', 'F', 'slug', 'heloise-fictbreak')))$$,
  '23505', null, 'a soft hyphen does not make a second athlete');
select throws_ok(
  $$select admin_create_athletes(jsonb_build_array(jsonb_build_object('index', 0,
    'name', chr(8238) || 'Héloïse Fictbreak', 'country', 'FRA', 'gender', 'F', 'slug', 'heloise-fictbreak')))$$,
  '23505', null, 'a right-to-left mark does not make a second athlete');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Fict Jumelle","country":"FRA","gender":"F","slug":"fict-jumelle"},
                                   {"index":1,"name":"FICT  jumelle","country":"FRA","gender":"F","slug":"fict-jumelle"}]')$$,
  '23505', null, 'a twin inside the batch is refused');
select is((select count(*)::int from athletes where slug like 'fict-jumelle%'), 0,
  'and nothing of that batch is written');
select is(jsonb_array_length(admin_create_athletes(
  '[{"index":0,"name":"Fict Doublenvoi","country":"FRA","gender":"M","slug":"fict-doublenvoi"}]')), 1,
  'the admin creates a batch');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Fict Doublenvoi","country":"FRA","gender":"M","slug":"fict-doublenvoi"}]')$$,
  '23505', null, 'the same batch sent twice is refused');
select is((select count(*)::int from athletes where slug like 'fict-doublenvoi%'), 1,
  'a double send leaves one athlete');
select throws_ok($$select admin_create_athletes('[["Fict Tableau"]]')$$, '22023', null,
  'an item that is not an object is refused');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"Fict Mauvaislien","country":"FRA","gender":"M","slug":"../admin"}]')$$,
  '22023', null, 'a slug with a path is refused');
select throws_ok(
  $$select admin_create_athletes(jsonb_build_array(jsonb_build_object('index', 0,
    'name', repeat('a', 121), 'country', 'FRA', 'gender', 'M', 'slug', 'fict-long')))$$,
  '22023', null, 'a name over 120 characters is refused');
select throws_ok(
  $$select admin_add_athlete_name_variants(jsonb_build_array(jsonb_build_object(
    'athlete', 'b5b80000-aaaa-0000-0000-000000000001', 'name', repeat('a', 121))))$$,
  '22023', null, 'a variant over 120 characters is refused');

select * from finish();
rollback;
