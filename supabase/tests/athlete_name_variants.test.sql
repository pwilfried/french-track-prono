-- pgTAP (#1914): an admin keeps a name read in a file as a variant of an athlete; a player cannot.
begin;
select plan(6);

insert into auth.users (id, email) values
  ('abababab-0000-0000-0000-000000000021', 'player@example.test'),
  ('abababab-0000-0000-0000-000000000022', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('abababab-0000-0000-0000-000000000021', 'Joueur', now()),
  ('abababab-0000-0000-0000-000000000022', 'Admin', now());
update profiles set is_admin = true where id = 'abababab-0000-0000-0000-000000000022';
insert into athletes (id, slug, name, country_code, gender)
values ('abababab-0000-0000-0000-0000000000a1', 'ines-valadier-test', 'Inès Valadier', 'FRA', 'F');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000021","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$select admin_add_athlete_name_variants('[{"athlete":"abababab-0000-0000-0000-0000000000a1","name":"Ines Valadie"}]')$$,
  '42501', null, 'a player cannot add a variant');
select is((select count(*)::int from athlete_name_variants), 0, 'a player reads no variant');

select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000022","role":"authenticated","aal":"aal2"}', true);
select is(admin_add_athlete_name_variants(
  '[{"athlete":"abababab-0000-0000-0000-0000000000a1","name":"Ines  Valadie"}]'), 1,
  'an admin adds a variant');
select is(admin_add_athlete_name_variants(
  '[{"athlete":"abababab-0000-0000-0000-0000000000a1","name":"Ines Valadie"}]'), 1,
  'the same variant again is accepted');
select is((select count(*)::int from athlete_name_variants), 1, 'the same variant is kept once');
select throws_ok(
  $$select admin_add_athlete_name_variants('[{"athlete":"abababab-0000-0000-0000-0000000000ff","name":"Ines Valadie"}]')$$,
  '22023', null, 'an unknown athlete is refused');

select * from finish();
rollback;
