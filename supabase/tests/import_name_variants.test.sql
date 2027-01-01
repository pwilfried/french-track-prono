-- pgTAP (#2924): the spelling of a name the admin linked to a known athlete is kept by the program
-- PDF and the pasted start list; « Tout annuler » of a program takes back what it added.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('d2924000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2924000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2924000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2924000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2924000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('names-meet-2099', 'Meeting prénoms', '2099-06-28', '2099-06-28', true);
insert into athletes (id, slug, name, country_code, gender)
values ('d2924000-0000-0000-0000-0000000000a1', 'mondo-inventis', 'Mondo Inventis', 'SWE', 'M');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select 'd2924000-0000-0000-0000-0000000000e1', id, 'names-paste-2099', '200 m', 'M',
       '2099-06-28T18:00:00Z', '2099-06-28T17:55:00Z'
from competitions where slug = 'names-meet-2099';

create function pg_temp.import(p_variant text) returns jsonb language sql as $$
  select admin_import_program('names-meet-2099',
    jsonb_build_array(jsonb_build_object(
      'slug', null, 'new_slug', 'names-meet-2099-m-100-m', 'discipline', '100 m', 'gender', 'M',
      'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(jsonb_build_object(
        'athlete_id', 'd2924000-0000-0000-0000-0000000000a1', 'variant', p_variant)))),
    '[]')
$$;
grant execute on function pg_temp.import(text) to authenticated;
create function pg_temp.paste(p_variant text) returns void language sql as $$
  select admin_import_start_list('d2924000-0000-0000-0000-0000000000e1',
    jsonb_build_array(jsonb_build_object('athlete_id', 'd2924000-0000-0000-0000-0000000000a1',
                                         'season_best', '20.10', 'variant', p_variant)), '[]')
$$;
grant execute on function pg_temp.paste(text) to authenticated;
create function pg_temp.names() returns text[] language sql stable as $$
  select coalesce(array_agg(name order by name), '{}') from athlete_name_variants
  where athlete_id = 'd2924000-0000-0000-0000-0000000000a1'
$$;
grant execute on function pg_temp.names() to authenticated;

select ok(not has_function_privilege('authenticated', 'private.keep_name_variant(uuid, text)',
  'execute'), 'nobody keeps a spelling directly');
select ok(not has_function_privilege('anon', 'private.keep_name_variant(uuid, text)', 'execute'),
  'a visitor does not either');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2924000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.import('Armandus Inventis')$$, '42501', null,
  'a player keeps no spelling through a program');
select throws_ok($$select pg_temp.paste('Armandus Inventis')$$, '42501', null,
  'a player keeps no spelling through a start list');

select set_config('request.jwt.claims',
  '{"sub":"d2924000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is(pg_temp.names(), '{}'::text[], 'the refused imports kept nothing');
select throws_ok($$select pg_temp.import('<b>')$$, '22023', null, 'a spelling with « < » is refused');
select throws_ok($$select pg_temp.import('x')$$, '22023', null, 'a spelling of one letter is refused');
select throws_ok($$select pg_temp.paste(repeat('x', 121))$$, '22023', null,
  'a spelling too long is refused');
select is((select count(*)::int from events where slug = 'names-meet-2099-m-100-m'), 0,
  'a refused spelling leaves no final');

select lives_ok($$select pg_temp.import('  Armandus   Inventis ')$$, 'an admin links the name');
select is(pg_temp.names(), array['Armandus Inventis'], 'the spelling is kept, tidied');
select lives_ok($$select admin_undo_program_import('names-meet-2099')$$, 'an admin undoes it all');
select is(pg_temp.names(), '{}'::text[], 'the spelling the import added goes');

select lives_ok($$select pg_temp.paste('Armandus Inventis')$$, 'an admin links it in a pasted list');
select is(pg_temp.names(), array['Armandus Inventis'], 'the spelling is kept');
select is((select season_best from entries
           where event_id = 'd2924000-0000-0000-0000-0000000000e1'), '20.10',
  'the start list is saved as before');

-- Known before the import: its undo leaves it.
select pg_temp.import('Armandus Inventis');
select lives_ok($$select admin_undo_program_import('names-meet-2099')$$, 'an admin undoes again');
select is(pg_temp.names(), array['Armandus Inventis'], 'a spelling kept before the import stays');

select * from finish();
rollback;
