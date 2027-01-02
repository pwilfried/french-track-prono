-- pgTAP (#3393): undoing an import keeps an athlete it created when someone known before it has been
-- merged into them since: that person has no other file left. The controls: an athlete never touched,
-- and two athletes of the same import merged together, still go.
begin;
select plan(13);

create function pg_temp.id_of(p text) returns uuid language sql stable as $$
  select id from public.athletes where slug = 'garde3393-' || p
$$;
-- A birth date is not read through the API.
create function pg_temp.born(p text) returns date language sql stable security definer as $$
  select birth_date from public.athletes where slug = 'garde3393-' || p
$$;
create function pg_temp.merge(p_from text, p_into text) returns text language sql as $$
  select public.admin_merge_athlete(pg_temp.id_of(p_from), pg_temp.id_of(p_into))
$$;
create function pg_temp.new_athlete(p_index int, p text) returns jsonb language sql immutable as $$
  select jsonb_build_object('index', p_index, 'name', 'Nouveau ' || p, 'country', 'FRA',
                            'gender', 'M', 'slug', 'garde3393-' || p)
$$;
create function pg_temp.final(p_discipline text, p_slug text, p_entries jsonb) returns jsonb
language sql immutable as $$
  select jsonb_build_object(
    'slug', null, 'new_slug', p_slug, 'discipline', p_discipline, 'gender', 'M',
    'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
    'move', false, 'remove', '[]'::jsonb, 'entries', p_entries)
$$;
grant execute on function pg_temp.id_of(text), pg_temp.born(text), pg_temp.merge(text, text),
  pg_temp.new_athlete(int, text), pg_temp.final(text, text, jsonb) to authenticated;

insert into auth.users (id, email) values
  ('d3393000-0000-0000-0000-000000000009', 'admin3393@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3393000-0000-0000-0000-000000000009', 'Admin3393', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('garde3393', 'Meeting garde', '2099-06-28', '2099-06-28', true);
-- Known before the imports, with a birth date and nothing else.
insert into athletes (slug, name, country_code, gender, birth_date)
select 'garde3393-' || k, 'Inventée ' || k, 'FRA', 'M', '1999-01-01'
from unnest(array['ancien', 'ancien2', 'ancien3']) k;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d3393000-0000-0000-0000-000000000009","role":"authenticated","aal":"aal2"}', true);

-- new0 receives « ancien »; new1 then new2 receive « ancien2 »; new3 is never touched; new4 goes
-- into new5, of the same import. Two athletes of one final cannot be merged: hence the 200 m.
select lives_ok($$select admin_import_program('garde3393', jsonb_build_array(
    pg_temp.final('100 m', 'garde3393-m-100-m',
      (select jsonb_agg(jsonb_build_object('new', n, 'marks', '[]'::jsonb))
       from unnest(array[0, 1, 3, 4]) n)),
    pg_temp.final('200 m', 'garde3393-m-200-m', '[{"new":2,"marks":[]},{"new":5,"marks":[]}]'
      || jsonb_build_array(jsonb_build_object(
        'athlete_id', pg_temp.id_of('ancien'), 'variant', 'Autre Ancien',
        'marks', '[{"kind":"pr","mark":"20.10"}]'::jsonb)))),
  (select jsonb_agg(pg_temp.new_athlete(n, 'new' || n)) from generate_series(0, 5) n))$$,
  'a program creates six athletes and gives a PB to one already known');
select is((select count(*)::int from athletes where slug like 'garde3393-new%'), 6, 'the six exist');
select pg_temp.merge('ancien', 'new0'), pg_temp.merge('ancien2', 'new1'), pg_temp.merge('new4', 'new5');
select pg_temp.merge('new1', 'new2');
select is((select mark from athlete_records where athlete_id = pg_temp.id_of('new0')), '20.10',
  'the merge gives the PB to the athlete created');

select lives_ok($$select admin_undo_program_import('garde3393')$$, 'the import is undone');
select is(pg_temp.born('new0'), '1999-01-01'::date,
  'the athlete who received someone known before the import stays, with their birth date');
select is((select count(*)::int from athlete_records where athlete_id = pg_temp.id_of('new0')), 0,
  'without the PB of the import');
select is((select count(*)::int from athlete_name_variants where athlete_id = pg_temp.id_of('new0')
           and name = 'Autre Ancien'), 0, 'nor its spelling');
select is(pg_temp.born('new2'), '1999-01-01'::date,
  'the same after two merges');
select is((select count(*)::int from athletes where slug = 'garde3393-new3'), 0,
  'an athlete created and never touched goes');
select is((select count(*)::int from athletes where slug in ('garde3393-new4', 'garde3393-new5')), 0,
  'two athletes of the import merged together go');

-- The import of a meeting: all its athletes go, or none.
select admin_import_race_meeting(null, 'Meeting 3393', date '2025-06-01', 'diamond_league', 'results',
  '[{"new":0,"event":"100m Men"}]', '[]',
  jsonb_build_array(pg_temp.new_athlete(0, 'meeting')), '[]');
select pg_temp.merge('ancien3', 'meeting');
select throws_ok($$select admin_undo_meeting_import(
  (select id from race_history_meetings where name = 'Meeting 3393'))$$,
  'FT070', null, 'the import of a meeting is not undone after such a merge');
select is(pg_temp.born('meeting'), '1999-01-01'::date,
  'the person known before it stays');

select ok(not has_function_privilege('authenticated', 'private.holding_others(uuid[])', 'execute')
      and not has_function_privilege('anon', 'private.holding_others(uuid[])', 'execute'),
  'nobody reads the merges of the log through the function');

select * from finish();
rollback;
