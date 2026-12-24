-- pgTAP (#2057): the program of a competition from its start list PDF, created in one call: rights,
-- the checks the server makes again, a new version of the PDF, and « Tout annuler ».
begin;
select plan(34);

insert into auth.users (id, email) values
  ('d2057000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2057000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2057000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2057000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2057000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('pdf-meet-2099', 'Meeting PDF', current_date + 30, current_date + 30, true);
insert into athletes (slug, name, country_code, gender)
values ('connu-programme', 'Connu Programme', 'FRA', 'M'),
       ('autre-programme', 'Autre Programme', 'BEL', 'M'),
       ('troisieme-programme', 'Troisieme Programme', 'ESP', 'M');

-- One final of 800 m: two known athletes and a new one.
create function pg_temp.program(p_new_name text default 'Nouveau Programme') returns jsonb
language sql stable as $$
  select jsonb_build_array(jsonb_build_object(
    'slug', null, 'new_slug', 'pdf-meet-2099-m-800-m', 'discipline', '800 m', 'gender', 'M',
    'starts_at', now() + interval '30 days', 'lock_at', now() + interval '30 days' - interval '5 minutes',
    'move', false, 'remove', '[]'::jsonb,
    'entries', jsonb_build_array(
      jsonb_build_object('athlete_id', (select id from athletes where slug = 'connu-programme')),
      jsonb_build_object('athlete_id', (select id from athletes where slug = 'autre-programme')),
      jsonb_build_object('new', 0))))
$$;
grant execute on function pg_temp.program(text) to authenticated;
create function pg_temp.newcomers(p_name text default 'Nouveau Programme') returns jsonb
language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('index', 0, 'name', p_name, 'country', 'FRA',
                                              'slug', 'nouveau-programme', 'gender', 'M',
                                              'team', false))
$$;
grant execute on function pg_temp.newcomers(text) to authenticated;

set local role authenticated;

select ok(not has_function_privilege('anon', 'admin_import_program(text, jsonb, jsonb)', 'execute'),
  'a visitor cannot import a program');
select ok(not has_function_privilege('anon', 'admin_undo_program_import(text)', 'execute'),
  'a visitor cannot undo a program import');
select ok(not has_function_privilege('anon', 'admin_program_finals(text)', 'execute'),
  'a visitor cannot read the finals of a program');
select ok(not has_function_privilege('authenticated', 'private.undo_program_import(admin_actions)',
  'execute'), 'nobody calls the undo of a line directly');

select set_config('request.jwt.claims',
  '{"sub":"d2057000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(), pg_temp.newcomers())$$,
  '42501', null, 'a player cannot import a program');
select throws_ok($$select * from admin_program_finals('pdf-meet-2099')$$,
  '42501', null, 'a player cannot read the podium counts of a program');
select throws_ok($$select admin_undo_program_import('pdf-meet-2099')$$,
  '42501', null, 'a player cannot undo a program import');

select set_config('request.jwt.claims',
  '{"sub":"d2057000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(), pg_temp.newcomers())$$,
  '42501', null, 'an admin without the second factor cannot import a program');

select set_config('request.jwt.claims',
  '{"sub":"d2057000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

-- The server checks it all again: nothing of the preview is trusted.
select throws_ok($$select admin_import_program('nowhere', pg_temp.program(), pg_temp.newcomers())$$,
  'FT004', null, 'an unknown competition is refused');
select throws_ok($$select admin_import_program('pdf-meet-2099',
    jsonb_set(pg_temp.program(), '{0,discipline}', '"1500 m fauteuil"'), pg_temp.newcomers())$$,
  '22023', null, 'a discipline missing from the catalogue is refused');
select throws_ok($$select admin_import_program('pdf-meet-2099',
    jsonb_set(pg_temp.program(), '{0,lock_at}', to_jsonb(now() + interval '31 days')), pg_temp.newcomers())$$,
  '22023', null, 'a lock after the start is refused');
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(), '[]')$$,
  '22023', null, 'a line naming a new athlete that is not given is refused');
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(),
    pg_temp.newcomers('<script>x</script>'))$$,
  '22023', null, 'a new name with angle brackets is refused');
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(),
    pg_temp.newcomers('CONNU programme'))$$,
  '23505', null, 'a new athlete already in the catalogue is refused');
select is((select count(*)::int from events e join competitions c on c.id = e.competition_id
           where c.slug = 'pdf-meet-2099'), 0, 'a refused program leaves no event');

select is(admin_import_program('pdf-meet-2099', pg_temp.program(), pg_temp.newcomers()),
  '{"created": 1, "updated": 0, "entries": 3, "athletes": 1}'::jsonb,
  'an admin creates the program: one final, three entries, one new athlete');
select is((select array_agg(a.slug::text order by a.slug) from entries en
           join events e on e.id = en.event_id join athletes a on a.id = en.athlete_id
           where e.slug = 'pdf-meet-2099-m-800-m'),
  array['autre-programme', 'connu-programme', 'nouveau-programme'], 'the final has its entries');
select is((select is_draft from competitions where slug = 'pdf-meet-2099'), true,
  'the competition keeps its state');
select is((select count(*)::int from admin_actions
           where action = 'edit_competition' and reversible and payload ->> 'action' = 'import_program'
             and payload ->> 'competition' = 'pdf-meet-2099'), 1,
  'the import is one reversible line of the Historique');
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.program(), '[]')$$,
  '22023', null, 'the same final cannot be created twice (a new line still names a new athlete)');
select throws_ok($$select admin_import_program('pdf-meet-2099',
    jsonb_set(jsonb_set(pg_temp.program(), '{0,entries}', '[]'), '{0,new_slug}', '"autre"'), '[]')$$,
  '23505', null, 'a second final of the same discipline is refused');

-- Someone predicted: the absent they named cannot be removed, the import cannot be undone.
reset role;
-- The podium is written directly: the lock rules of a prediction are not what is tested here.
set local session_replication_role = replica;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select 'd2057000-0000-0000-0000-000000000001', e.id, e.competition_id,
       (select id from athletes where slug = 'connu-programme'),
       (select id from athletes where slug = 'autre-programme'),
       (select id from athletes where slug = 'nouveau-programme')
from events e where e.slug = 'pdf-meet-2099-m-800-m';
set local session_replication_role = origin;
create temp table moved as select now() + interval '30 days' + interval '20 minutes' as at;
grant select on moved to authenticated;
create function pg_temp.update(p_remove text) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object(
    'slug', 'pdf-meet-2099-m-800-m', 'discipline', '800 m', 'gender', 'M',
    'starts_at', (select at from moved), 'lock_at', (select at from moved) - interval '5 minutes',
    'move', true,
    'remove', jsonb_build_array((select id from athletes where slug = p_remove)),
    'entries', jsonb_build_array(
      jsonb_build_object('athlete_id', (select id from athletes where slug = 'connu-programme')),
      jsonb_build_object('athlete_id', (select id from athletes where slug = 'troisieme-programme')))))
$$;
grant execute on function pg_temp.update(text) to authenticated;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2057000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select is((select podiums from admin_program_finals('pdf-meet-2099') f
           where f.name = 'Nouveau Programme'), 1,
  'an admin reads how many podiums name an entrant');
select throws_ok($$select admin_import_program('pdf-meet-2099', pg_temp.update('nouveau-programme'), '[]')$$,
  '23503', null, 'an absent named in a podium cannot be removed');
select throws_ok($$select admin_undo_program_import('pdf-meet-2099')$$,
  'FT070', null, 'a program someone predicted cannot be undone');

reset role;
delete from predictions where user_id = 'd2057000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2057000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select is(admin_import_program('pdf-meet-2099', pg_temp.update('nouveau-programme'), '[]'),
  '{"created": 0, "updated": 1, "entries": 1, "athletes": 0}'::jsonb,
  'a new version adds the newcomer to the final already created');
select is((select starts_at from events where slug = 'pdf-meet-2099-m-800-m'),
  (select at from moved), 'the time the admin took is saved');
select is((select array_agg(a.slug::text order by a.slug) from entries en
           join events e on e.id = en.event_id join athletes a on a.id = en.athlete_id
           where e.slug = 'pdf-meet-2099-m-800-m'),
  array['autre-programme', 'connu-programme', 'troisieme-programme'],
  'the absent the admin removed leaves, the absent kept by default stays');

-- « Tout annuler »: the last import first, then the first one.
select lives_ok($$select admin_undo_program_import('pdf-meet-2099')$$,
  'an admin undoes the new version');
select is((select array_agg(a.slug::text order by a.slug) from entries en
           join events e on e.id = en.event_id join athletes a on a.id = en.athlete_id
           where e.slug = 'pdf-meet-2099-m-800-m'),
  array['autre-programme', 'connu-programme', 'nouveau-programme'],
  'the undo puts the start list back');
select isnt((select starts_at from events where slug = 'pdf-meet-2099-m-800-m'),
  (select at from moved), 'the undo puts the time back');
select lives_ok($$select admin_undo_program_import('pdf-meet-2099')$$,
  'an admin undoes the program while nobody predicted');
select is((select count(*)::int from events where slug = 'pdf-meet-2099-m-800-m')
          + (select count(*)::int from athletes where slug = 'nouveau-programme'), 0,
  'the undo removes the final and the athlete the import created');
select is((select count(*)::int from athletes where slug = 'connu-programme'), 1,
  'an athlete the import did not create stays');
select throws_ok($$select admin_undo_program_import('pdf-meet-2099')$$,
  'P0002', null, 'nothing is left to undo');

select * from finish();
rollback;
