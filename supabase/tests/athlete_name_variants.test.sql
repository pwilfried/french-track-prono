-- pgTAP (#1914, #3344): an admin keeps a name read in a file as a variant of an athlete, and removes
-- one linked by mistake; a player cannot.
begin;
select plan(15);

insert into auth.users (id, email) values
  ('abababab-0000-0000-0000-000000000021', 'player@example.test'),
  ('abababab-0000-0000-0000-000000000022', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('abababab-0000-0000-0000-000000000021', 'Joueur', now()),
  ('abababab-0000-0000-0000-000000000022', 'Admin', now());
update profiles set is_admin = true where id = 'abababab-0000-0000-0000-000000000022';
insert into athletes (id, slug, name, country_code, gender)
values ('abababab-0000-0000-0000-0000000000a1', 'ines-valadier-test', 'Inès Valadier', 'FRA', 'F'),
       ('abababab-0000-0000-0000-0000000000a2', 'ines-valadon-test', 'Inès Valadon', 'FRA', 'F');
create function pg_temp.remove() returns void language sql as $$
  select admin_remove_athlete_name_variant('abababab-0000-0000-0000-0000000000a1', 'Ines Valadie')
$$;
grant execute on function pg_temp.remove() to authenticated;
create function pg_temp.kept() returns text[] language sql stable as $$
  select coalesce(array_agg(right(athlete_id::text, 2) || ' ' || name order by athlete_id, name), '{}')
  from public.athlete_name_variants where athlete_id::text like 'abababab-%'
$$;
grant execute on function pg_temp.kept() to authenticated;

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

-- Linked by mistake (#3344): only an admin with the second factor takes the spelling away.
select admin_add_athlete_name_variants('[
  {"athlete":"abababab-0000-0000-0000-0000000000a1","name":"Nes Valadier"},
  {"athlete":"abababab-0000-0000-0000-0000000000a2","name":"Ines Valadie"}]');
select ok(not has_function_privilege('anon', 'admin_remove_athlete_name_variant(uuid, text)',
  'execute'), 'a visitor cannot remove a variant');
select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000021","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.remove()$$, '42501', null, 'a player cannot remove a variant');
select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000022","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select pg_temp.remove()$$, '42501', null,
  'nor can an admin without the second factor');
select set_config('request.jwt.claims',
  '{"sub":"abababab-0000-0000-0000-000000000022","role":"authenticated","aal":"aal2"}', true);
select is(pg_temp.kept(), array['a1 Ines Valadie', 'a1 Nes Valadier', 'a2 Ines Valadie'],
  'the refused calls removed nothing');
select lives_ok($$select pg_temp.remove()$$, 'an admin removes a variant');
select is(pg_temp.kept(), array['a1 Nes Valadier', 'a2 Ines Valadie'],
  'the other variants, and the same one of another athlete, stay');
select lives_ok($$select pg_temp.remove()$$, 'removing it again changes nothing');
select is(pg_temp.kept(), array['a1 Nes Valadier', 'a2 Ines Valadie'], 'the others still stay');
reset role;
select is((select count(*)::int from admin_actions
           where action = 'edit_athlete' and payload ->> 'removed_variant' = 'Ines Valadie'), 1,
  'the removal is logged once');

select * from finish();
rollback;
