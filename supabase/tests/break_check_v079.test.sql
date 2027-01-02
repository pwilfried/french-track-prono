-- pgTAP: the attacks of the v0.79 break check (#3222) on the program import: without the second
-- factor or an account, twice in a row, on a locked final, with impossible marks, undone step by step.
-- Each refusal has its control: the same call passes for the admin. Rolled back at the end.
begin;
select plan(24);

create function pg_temp.act_as(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user,
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
-- One 100 m final of the men: the known athlete with this entry, a new man « Camille Casse ».
create function pg_temp.import(p_entry jsonb, p_slug text default null, p_gender text default 'M')
returns jsonb language sql as $$
  select admin_import_program('casse3222',
    jsonb_build_array(jsonb_build_object(
      'slug', p_slug, 'new_slug', 'casse3222-' || lower(p_gender), 'discipline', '100 m',
      'gender', p_gender, 'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(p_entry))),
    case when p_entry ? 'new' then jsonb_build_array(jsonb_build_object('index', 0,
      'name', 'Camille Casse', 'country', 'FRA', 'slug', 'camille-casse3222', 'gender', p_gender,
      'team', false)) else '[]' end)
$$;
create function pg_temp.known(p_more jsonb default '{}') returns jsonb language sql immutable as $$
  select jsonb_build_object('athlete_id', 'd3222000-0000-0000-0000-0000000000a1') || p_more
$$;
create function pg_temp.file() returns text[] language sql stable as $$
  select array_agg(kind || ' ' || mark order by kind) from public.athlete_records
  where athlete_id = 'd3222000-0000-0000-0000-0000000000a1'
$$;
create function pg_temp.spellings() returns int language sql stable as $$
  select count(*)::int from public.athlete_name_variants
  where athlete_id = 'd3222000-0000-0000-0000-0000000000a1'
$$;
grant execute on function pg_temp.act_as(text, text), pg_temp.import(jsonb, text, text),
  pg_temp.known(jsonb), pg_temp.file(), pg_temp.spellings() to authenticated, anon;

-- 1 plays, 9 is the admin.
insert into auth.users (id, email) values
  ('d3222000-0000-0000-0000-000000000001', 'casse3222-1@example.test'),
  ('d3222000-0000-0000-0000-000000000009', 'casse3222-9@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3222000-0000-0000-0000-000000000001', 'Casse3222', now(), false),
  ('d3222000-0000-0000-0000-000000000009', 'Casseadmin3222', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft, venue)
values ('casse3222', 'Casse Programme', '2099-06-28', '2099-06-28', true, 'outdoor');
insert into athletes (id, slug, name, country_code, gender)
values ('d3222000-0000-0000-0000-0000000000a1', 'connu-casse3222', 'Connu Casse', 'FRA', 'M');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
values ('d3222000-0000-0000-0000-0000000000a1', '100 m', 'pr', '10.50', 10.50, 'admin');

-- Without an account, or without the second factor.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select pg_temp.import(pg_temp.known())$$, '42501', null,
  'a visitor imports no program');
set local role authenticated;
select pg_temp.act_as('d3222000-0000-0000-0000-000000000009', 'aal1');
select throws_ok($$select pg_temp.import(pg_temp.known('{"marks":[{"kind":"pr","mark":"10.10"}]}'))$$,
  '42501', null, 'an admin without the second factor imports no program');
select throws_ok($$select admin_undo_program_import('casse3222')$$, '42501', null,
  'nor undoes one');
select is(pg_temp.file(), array['pr 10.50'], 'the file did not change');

-- Impossible marks.
select pg_temp.act_as('d3222000-0000-0000-0000-000000000009', 'aal2');
select throws_ok(format('select pg_temp.import(pg_temp.known(%L))',
    jsonb_build_object('marks', jsonb_build_array(jsonb_build_object('kind', 'pr', 'mark', m)))),
  '22023', null, 'the mark « ' || m || ' » is refused')
from unnest(array['NaN', 'Infinity', '-10.10', '<b>10.10</b>']) m;

-- The control: the same import passes, then sent again it writes nothing more.
select is(pg_temp.import(pg_temp.known(
    '{"marks":[{"kind":"pr","mark":"10.40"}],"variant":"Inconnu Casse"}')) ->> 'created', '1',
  'the admin imports the program');
select is(pg_temp.file(), array['pr 10.40'], 'the better mark is written');
select is(pg_temp.spellings(), 1, 'the spelling is kept');
select throws_ok($$select pg_temp.import(pg_temp.known())$$, '23505', null,
  'sent twice, the final is not created again');

-- A second version, with a better mark again: undone step by step, each file goes back.
select lives_ok($$select pg_temp.import(
  pg_temp.known('{"marks":[{"kind":"pr","mark":"10.30"}]}'), 'casse3222-m')$$,
  'a new version updates the final');
select is(pg_temp.file(), array['pr 10.30'], 'the better mark of the new version is written');

-- Once the final is locked, the same call changes nothing.
reset role;
update events set starts_at = now() + interval '1 minute', lock_at = now() - interval '1 minute'
where slug = 'casse3222-m';
set local role authenticated;
select pg_temp.import(pg_temp.known(
  '{"marks":[{"kind":"pr","mark":"10.00"}],"variant":"Tard Casse"}'), 'casse3222-m');
select is(pg_temp.file(), array['pr 10.30'], 'the import of a locked final writes no mark');
select is(pg_temp.spellings(), 1, 'nor any spelling');
reset role;
update events set starts_at = '2099-06-28T18:00:00Z', lock_at = '2099-06-28T17:55:00Z'
where slug = 'casse3222-m';
set local role authenticated;
select admin_undo_program_import('casse3222');
select admin_undo_program_import('casse3222');
select is(pg_temp.file(), array['pr 10.40'], 'undoing the second version gives back the first mark');
select lives_ok($$select admin_undo_program_import('casse3222')$$, 'the first import is undone too');
select is(pg_temp.file(), array['pr 10.50'], 'the file has the mark it had before both');
select is(pg_temp.spellings(), 0, 'and no spelling left');

-- A man and a woman of the same name are created; a second man is not.
select lives_ok($$select pg_temp.import('{"new":0}', null, 'M')$$, 'a man is created');
select lives_ok($$select pg_temp.import('{"new":0}', null, 'F')$$,
  'a woman of the same name is created too');
select throws_ok($$select admin_create_athletes('[{"index":0,"name":"CASSE camille","country":"FRA","gender":"M","slug":"bis3222"},{"index":1,"name":"Camille Càsse","country":"FRA","gender":"M","slug":"ter3222"}]', 'program_pdf')$$,
  '23505', null, 'a second man of that name, accents aside, is not');
select is((select count(*)::int from athletes where name = 'Camille Casse'), 2,
  'they are two athletes');

select * from finish();
rollback;
