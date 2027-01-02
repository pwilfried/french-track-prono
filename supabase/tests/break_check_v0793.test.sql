-- pgTAP: the attacks of the v0.79.3 break check (#3373) on the records form (#3370) and on the undo
-- of a program import after a merge (#3371). Each refusal has its control: the same call passes for
-- the admin. Rolled back at the end.
begin;
select plan(21);

create function pg_temp.act_as(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user,
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
create function pg_temp.athlete(p text) returns uuid language sql immutable as $$
  select ('d3373000-0000-0000-0000-0000000000' || p)::uuid
$$;
create function pg_temp.file(p text) returns text[] language sql stable as $$
  select coalesce(array_agg(surface || ' ' || kind || ' ' || mark || ' ' || source
                            order by discipline, surface, kind), '{}')
  from public.athlete_records where athlete_id = pg_temp.athlete(p)
$$;
create function pg_temp.names(p text) returns text[] language sql stable as $$
  select coalesce(array_agg(name order by name), '{}') from public.athlete_name_variants
  where athlete_id = pg_temp.athlete(p)
$$;
-- The 200 m final of the men, created then updated.
create function pg_temp.import(p_entries jsonb, p_new jsonb default '[]', p_slug text default null)
returns jsonb language sql as $$
  select admin_import_program('casse3373',
    jsonb_build_array(jsonb_build_object(
      'slug', p_slug, 'new_slug', 'casse3373-m', 'discipline', '200 m', 'gender', 'M',
      'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb, 'entries', p_entries)),
    p_new)
$$;
-- The SB of the PDF as the form sends it back: same mark, no date.
create function pg_temp.send_back() returns void language sql as $$
  select admin_set_athlete_record(pg_temp.athlete('a1'), '200 m', 'sb', '20.40', 20.40, null)
$$;
grant execute on function pg_temp.act_as(text, text), pg_temp.athlete(text), pg_temp.file(text),
  pg_temp.names(text), pg_temp.import(jsonb, jsonb, text), pg_temp.send_back()
  to authenticated, anon;

-- 1 plays, 9 is the admin.
insert into auth.users (id, email) values
  ('d3373000-0000-0000-0000-000000000001', 'casse3373-1@example.test'),
  ('d3373000-0000-0000-0000-000000000009', 'casse3373-9@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3373000-0000-0000-0000-000000000001', 'Casse3373', now(), false),
  ('d3373000-0000-0000-0000-000000000009', 'Casseadmin3373', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('casse3373', 'Casse Fusion', '2099-06-28', '2099-06-28', true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(k), 'casse3373-' || k, 'Inventée ' || k, 'FRA', 'M'
from unnest(array['a1', 'b1', 'b2', 'b3', 'c2', 'c3']) k;
-- a1: an outdoor SB of a PDF of a past season, an indoor one of the same mark. c3 has its own PB.
insert into athlete_records
  (athlete_id, discipline, kind, surface, mark, mark_value, record_date, source, verified) values
  (pg_temp.athlete('a1'), '200 m', 'sb', 'outdoor', '20.40', 20.40, '2020-06-01', 'start_list', false),
  (pg_temp.athlete('a1'), '200 m', 'sb', 'indoor', '20.60', 20.60, '2020-02-01', 'start_list', false),
  (pg_temp.athlete('c3'), '200 m', 'pr', 'outdoor', '20.90', 20.90, null, 'admin', true);

-- The answer « nothing to change » comes after the check of who asks, or it would tell the marks.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok('select pg_temp.send_back()', '42501', null,
  'a visitor sends no mark back, even unchanged');
select throws_ok($$select admin_undo_program_import('casse3373')$$, '42501', null,
  'nor undoes a program');
set local role authenticated;
select pg_temp.act_as('d3373000-0000-0000-0000-000000000001', 'aal2');
select throws_ok('select pg_temp.send_back()', '42501', null, 'nor does a player');
select throws_ok($$select admin_undo_program_import('casse3373')$$, '42501', null,
  'a player undoes no program');
select throws_ok($$select private.after_merges('{}')$$, '42501', null,
  'nor follows the merges of the log');
select pg_temp.act_as('d3373000-0000-0000-0000-000000000009', 'aal1');
select throws_ok('select pg_temp.send_back()', '42501', null,
  'nor does an admin without the second factor');
select pg_temp.act_as('d3373000-0000-0000-0000-000000000009', 'aal2');
select lives_ok('select pg_temp.send_back()', 'the admin does');
select is((select record_date from athlete_records where athlete_id = pg_temp.athlete('a1')
           and kind = 'sb' and surface = 'outdoor'), '2020-06-01'::date,
  'an SB of a past season is not brought into this one');

-- The indoor mark of a PDF does not stop the same mark typed outdoors.
select lives_ok($$select admin_set_athlete_record(
  pg_temp.athlete('a1'), '200 m', 'sb', '20.60', 20.60, null)$$,
  'the admin types outdoors the mark the PDF gave indoors');
select is(pg_temp.file('a1'), array['indoor sb 20.60 start_list', 'outdoor sb 20.60 admin'],
  'it is written outdoors, the indoor one stays');
select lives_ok($$select admin_set_athlete_record(
  pg_temp.athlete('a1'), '200 m', 'sb', null, null, null)$$, 'the admin empties it');
select is(pg_temp.file('a1'), array['indoor sb 20.60 start_list'], 'only the outdoor mark goes');

-- Two versions of the PDF around a merge, one mark corrected by hand after another merge.
select lives_ok($$select pg_temp.import(jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.athlete('b1'), 'variant', 'Autre Un',
                       'marks', '[{"kind":"pr","mark":"20.50"}]'::jsonb),
    jsonb_build_object('athlete_id', pg_temp.athlete('b2'), 'variant', 'Autre Deux',
                       'marks', '[{"kind":"pr","mark":"20.55"}]'::jsonb),
    jsonb_build_object('athlete_id', pg_temp.athlete('b3'), 'variant', 'Autre Trois',
                       'marks', '[{"kind":"pr","mark":"20.30"}]'::jsonb)))$$,
  'the admin imports a program');
select admin_merge_athlete(pg_temp.athlete('b1'), pg_temp.athlete('a1')),
       admin_merge_athlete(pg_temp.athlete('b2'), pg_temp.athlete('c2')),
       admin_merge_athlete(pg_temp.athlete('b3'), pg_temp.athlete('c3'));
select admin_set_athlete_record(pg_temp.athlete('c2'), '200 m', 'pr', '20.52', 20.52, null);
select lives_ok($$select pg_temp.import(jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.athlete('a1'), 'variant', 'Autre Encore',
                       'marks', '[{"kind":"pr","mark":"20.45"}]'::jsonb)), '[]', 'casse3373-m')$$,
  'then a new version, for the athlete kept');

select admin_undo_program_import('casse3373');
select is(pg_temp.file('a1'), array['indoor sb 20.60 start_list', 'outdoor pr 20.50 start_list'],
  'the new version undone, the mark of the first one is back');
select is(pg_temp.names('a1'), array['Autre Un'], 'and only its spelling stays');
select admin_undo_program_import('casse3373');
select is(pg_temp.file('a1'), array['indoor sb 20.60 start_list'], 'the first one undone, no mark is left');
select is(pg_temp.names('a1') || pg_temp.names('c2') || pg_temp.names('c3'), '{}'::text[],
  'nor any spelling');
select is(pg_temp.file('c2'), array['outdoor pr 20.52 admin'],
  'a mark corrected by hand after the merge stays');
select is(pg_temp.file('c3'), array['outdoor pr 20.90 admin'],
  'the PB the athlete kept had before the merge stays');
select is((select count(*)::int from athletes where slug like 'casse3373-%'), 3,
  'the three athletes kept stay');

select * from finish();
rollback;
