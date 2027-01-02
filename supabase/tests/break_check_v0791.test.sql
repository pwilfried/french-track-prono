-- pgTAP: the attacks of the v0.79.1 break check (#3347) on the indoor marks of a program PDF (#3342)
-- and on the spellings of a name (#3344). Each refusal has its control: the same call passes for the
-- admin. Rolled back at the end.
begin;
select plan(23);

create function pg_temp.act_as(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user,
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
-- The 60 m final of the men, created then updated, with one known athlete.
create function pg_temp.import(p_marks jsonb, p_more jsonb default '{}', p_slug text default null)
returns jsonb language sql as $$
  select admin_import_program('casse3347',
    jsonb_build_array(jsonb_build_object(
      'slug', p_slug, 'new_slug', 'casse3347-m', 'discipline', '60 m', 'gender', 'M',
      'starts_at', '2099-03-04T18:00:00Z', 'lock_at', '2099-03-04T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(jsonb_build_object(
        'athlete_id', 'd3347000-0000-0000-0000-0000000000a1', 'marks', p_marks) || p_more))),
    '[]')
$$;
create function pg_temp.file() returns text[] language sql stable as $$
  select array_agg(surface || ' ' || kind || ' ' || mark || ' ' || source order by surface, kind)
  from public.athlete_records where athlete_id = 'd3347000-0000-0000-0000-0000000000a1'
$$;
create function pg_temp.spellings() returns text[] language sql stable as $$
  select coalesce(array_agg(name order by name), '{}') from public.athlete_name_variants
  where athlete_id = 'd3347000-0000-0000-0000-0000000000a1'
$$;
grant execute on function pg_temp.act_as(text, text), pg_temp.import(jsonb, jsonb, text),
  pg_temp.file(), pg_temp.spellings() to authenticated, anon;

-- 1 plays, 9 is the admin.
insert into auth.users (id, email) values
  ('d3347000-0000-0000-0000-000000000001', 'casse3347-1@example.test'),
  ('d3347000-0000-0000-0000-000000000009', 'casse3347-9@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3347000-0000-0000-0000-000000000001', 'Casse3347', now(), false),
  ('d3347000-0000-0000-0000-000000000009', 'Casseadmin3347', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft, venue)
values ('casse3347', 'Casse Salle', '2099-03-04', '2099-03-06', true, 'indoor');
insert into athletes (id, slug, name, country_code, gender) values
  ('d3347000-0000-0000-0000-0000000000a1', 'connu-casse3347', 'Connu Cassalle', 'FRA', 'M'),
  ('d3347000-0000-0000-0000-0000000000a2', 'double-casse3347', 'Connus Cassalle', 'FRA', 'M');
-- An outdoor PB better than any of the PDF, and an indoor SB of a past season.
insert into athlete_records
  (athlete_id, discipline, kind, surface, mark, mark_value, record_date, source) values
  ('d3347000-0000-0000-0000-0000000000a1', '60 m', 'pr', 'outdoor', '6.50', 6.50, null, 'admin'),
  ('d3347000-0000-0000-0000-0000000000a1', '60 m', 'sb', 'indoor', '6.55', 6.55, '2020-02-01', 'admin');

-- Nobody but the admin with the second factor writes or undoes anything.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select pg_temp.import('[{"kind":"pr","mark":"6.60"}]')$$, '42501', null,
  'a visitor writes no indoor mark');
select throws_ok($$select admin_remove_athlete_name_variant(
  'd3347000-0000-0000-0000-0000000000a1', 'X')$$, '42501', null, 'nor removes a spelling');
set local role authenticated;
select pg_temp.act_as('d3347000-0000-0000-0000-000000000001', 'aal2');
select throws_ok($$select pg_temp.import('[{"kind":"pr","mark":"6.60"}]')$$, '42501', null,
  'a player writes no indoor mark');
select throws_ok($$select private.save_start_list_mark('d3347000-0000-0000-0000-0000000000a1',
  null, '{"kind":"pr","mark":"6.60"}')$$, '42501', null, 'not even by the function behind it');
select pg_temp.act_as('d3347000-0000-0000-0000-000000000009', 'aal1');
select throws_ok($$select pg_temp.import('[{"kind":"pr","mark":"6.60"}]')$$, '42501', null,
  'nor does an admin without the second factor');
select is(pg_temp.file(), array['indoor sb 6.55 admin', 'outdoor pr 6.50 admin'],
  'the file did not change');

-- Impossible marks.
select pg_temp.act_as('d3347000-0000-0000-0000-000000000009', 'aal2');
select throws_ok(format('select pg_temp.import(%L)',
    jsonb_build_array(jsonb_build_object('kind', k, 'mark', m))),
  '22023', null, 'the mark « ' || k || ' ' || m || ' » is refused')
from (values ('sb', 'NaN'), ('sb', '-6.60'), ('pr', '0.01'), ('wr', '6.10')) v (k, m);

-- The control, then a second version of the PDF: the marks are indoor ones each time.
select lives_ok($$select pg_temp.import(
  '[{"kind":"pr","mark":"6.60"},{"kind":"sb","mark":"6.70"}]', '{"variant":"Inconnu Cassalle"}')$$,
  'the admin imports the program');
select is(pg_temp.file(),
  array['indoor pr 6.60 start_list', 'indoor sb 6.70 start_list', 'outdoor pr 6.50 admin'],
  'the SB of this season takes the place of a better one of a past season, the outdoor PB stays');
select lives_ok($$select pg_temp.import('[{"kind":"pr","mark":"6.58"},{"kind":"sb","mark":"6.75"}]',
  '{}', 'casse3347-m')$$, 'a new version updates the final');
select is(pg_temp.file(),
  array['indoor pr 6.58 start_list', 'indoor sb 6.70 start_list', 'outdoor pr 6.50 admin'],
  'only the better mark is written');

-- The competition said outdoor between the import and its undo: the undo finds the marks anyway.
reset role;
update competitions set venue = 'outdoor' where slug = 'casse3347';
set local role authenticated;
select lives_ok($$select admin_undo_program_import('casse3347')$$, 'the new version is undone');
select is(pg_temp.file(),
  array['indoor pr 6.60 start_list', 'indoor sb 6.70 start_list', 'outdoor pr 6.50 admin'],
  'the first marks are back');
select lives_ok($$select admin_undo_program_import('casse3347')$$, 'the first import is undone');
select is(pg_temp.file(), array['indoor sb 6.55 admin', 'outdoor pr 6.50 admin'],
  'the file is as it was, the SB of the past season too');
select is(pg_temp.spellings(), '{}'::text[], 'and no spelling is left');

-- A spelling taken away, then the undo of the import that kept it.
select pg_temp.import('[]', '{"variant":"Inconnu Cassalle"}');
select is(pg_temp.spellings(), array['Inconnu Cassalle'], 'the import keeps a spelling');
select admin_remove_athlete_name_variant('d3347000-0000-0000-0000-0000000000a1', 'Inconnu Cassalle');
select is(pg_temp.spellings(), '{}'::text[], 'the admin takes it away');
select lives_ok($$select admin_undo_program_import('casse3347')$$,
  'the import is undone all the same');
select is((select count(*)::int from events where slug = 'casse3347-m'), 0, 'its final goes');

select * from finish();
rollback;
