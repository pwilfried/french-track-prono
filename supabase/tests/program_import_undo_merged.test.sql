-- pgTAP (#3371): « Tout annuler » of a program finds the spellings and the marks it gave to an
-- athlete merged into another one since, and leaves those the athlete kept already had.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('d3371000-0000-0000-0000-000000000002', 'admin3371@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3371000-0000-0000-0000-000000000002', 'Admin3371', now(), true);
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('d3371000-0000-0000-0000-0000000000c1', 'fusion3371', 'Meeting fusion', '2099-06-28', '2099-06-28', true),
  ('d3371000-0000-0000-0000-0000000000c2', 'passe3371', 'Meeting passé', '2026-06-28', '2026-06-28', false);
-- « a » is kept, « b » is its duplicate; « c3 » stands between the two in a double merge.
insert into athletes (id, slug, name, country_code, gender)
select ('d3371000-0000-0000-0000-0000000000' || k)::uuid, 'fusion3371-' || k, 'Inventée ' || k, 'FRA', 'M'
from unnest(array['a1', 'b1', 'a2', 'b2', 'a3', 'b3', 'c3', 'a4', 'b4']) k;

-- a1 has a result of 10.40 that the admin had set aside by hand: no record of the 100 m.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
values ('d3371000-0000-0000-0000-0000000000e2', 'd3371000-0000-0000-0000-0000000000c2',
        'passe3371-m-100-m', '100 m', 'M', '2026-06-28T18:00:00Z', '2026-06-28T17:55:00Z');
insert into entries (event_id, athlete_id)
values ('d3371000-0000-0000-0000-0000000000e2', 'd3371000-0000-0000-0000-0000000000a1');
insert into results (event_id, athlete_id, rank, mark)
values ('d3371000-0000-0000-0000-0000000000e2', 'd3371000-0000-0000-0000-0000000000a1', 1, '10.40');
delete from athlete_records where athlete_id = 'd3371000-0000-0000-0000-0000000000a1';
-- a2 already has the spelling and the mark the import gives to b2.
insert into athlete_name_variants (athlete_id, name)
values ('d3371000-0000-0000-0000-0000000000a2', 'Autre Personne 2');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source) values
  ('d3371000-0000-0000-0000-0000000000a2', '100 m', 'pr', '10.50', 10.50, 'start_list'),
  ('d3371000-0000-0000-0000-0000000000b4', '100 m', 'pr', '10.90', 10.90, 'admin');

create function pg_temp.names(p text) returns text[] language sql stable as $$
  select coalesce(array_agg(name order by name), '{}') from public.athlete_name_variants
  where athlete_id = ('d3371000-0000-0000-0000-0000000000' || p)::uuid
$$;
create function pg_temp.marks(p text) returns text[] language sql stable as $$
  select coalesce(array_agg(kind || ' ' || mark || ' ' || source order by kind), '{}')
  from public.athlete_records where athlete_id = ('d3371000-0000-0000-0000-0000000000' || p)::uuid
$$;
create function pg_temp.merge(p_from text, p_into text) returns text language sql as $$
  select public.admin_merge_athlete(('d3371000-0000-0000-0000-0000000000' || p_from)::uuid,
                                    ('d3371000-0000-0000-0000-0000000000' || p_into)::uuid)
$$;
grant execute on function pg_temp.names(text), pg_temp.marks(text), pg_temp.merge(text, text)
  to authenticated;

select ok(not has_function_privilege('authenticated', 'private.after_merges(jsonb)', 'execute'),
  'nobody reads the merges of the log through the function');
select ok(not has_function_privilege('anon', 'private.after_merges(jsonb)', 'execute'),
  'a visitor does not either');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d3371000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_import_program('fusion3371',
  jsonb_build_array(jsonb_build_object(
    'slug', null, 'new_slug', 'fusion3371-m-100-m', 'discipline', '100 m', 'gender', 'M',
    'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
    'move', false, 'remove', '[]'::jsonb,
    'entries', (select jsonb_agg(jsonb_build_object(
        'athlete_id', 'd3371000-0000-0000-0000-0000000000b' || n,
        'variant', 'Autre Personne ' || n,
        'marks', '[{"kind":"pr","mark":"10.50"}]'::jsonb)) from generate_series(1, 4) n))),
  '[]')$$, 'a program links four names to four duplicates');

select pg_temp.merge('b1', 'a1'), pg_temp.merge('b2', 'a2'), pg_temp.merge('b4', 'a4');
select pg_temp.merge('b3', 'c3');
select pg_temp.merge('c3', 'a3');
select is(pg_temp.names('a1') || pg_temp.names('a3'), array['Autre Personne 1', 'Autre Personne 3'],
  'the merges give the spellings to the athletes kept');
select is(pg_temp.marks('a1') || pg_temp.marks('a3'), array['pr 10.50 start_list', 'pr 10.50 start_list'],
  'and the marks');

select lives_ok($$select admin_undo_program_import('fusion3371')$$, 'the import is undone');
select is(pg_temp.names('a1'), '{}'::text[], 'the spelling the import added goes');
select is(pg_temp.names('a3'), '{}'::text[], 'even after two merges');
select is(pg_temp.names('a2'), array['Autre Personne 2'],
  'a spelling the athlete kept had before the merge stays');
select is(pg_temp.marks('a1'), '{}'::text[],
  'the mark of the import goes, a result set aside by hand does not come back');
select is(pg_temp.marks('a3'), '{}'::text[], 'the mark goes after two merges too');
select is(pg_temp.marks('a2'), array['pr 10.50 start_list'],
  'a mark the athlete kept had before the merge stays');
select is(pg_temp.marks('a4'), array['pr 10.90 admin'],
  'the mark the duplicate had before the import is back');

select * from finish();
rollback;
