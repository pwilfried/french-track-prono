-- pgTAP (#3081): a whole championship in one import: 1,000 new athletes at most, written within the
-- 8 s an admin's request may last, in a catalogue of 5,000 athletes, then undone. #3346: a marathon
-- has more than 80 entrants.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('d3081000-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d3081000-0000-0000-0000-000000000001', 'Admin3081', now(), true);
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('championnat-3081', 'Championnat 3081', '2099-06-27', '2099-06-28', true);
insert into athletes (slug, name, country_code, gender)
select 'catalogue-3081-' || i, 'Catalogue Numéro' || i, 'FRA', 'M' from generate_series(1, 5000) i;
analyze athletes;

-- 50 finals of 20 athletes each, all new.
create temp table program as
select jsonb_agg(jsonb_build_object(
  'slug', null, 'new_slug', 'championnat-3081-' || f.rank, 'discipline', f.discipline,
  'gender', f.gender, 'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
  'move', false, 'remove', '[]'::jsonb,
  'entries', (select jsonb_agg(jsonb_build_object('new', (f.rank - 1) * 20 + k))
              from generate_series(0, 19) k))) as events
from (select d.name as discipline, g as gender, row_number() over (order by d.name, g) as rank
      from disciplines d, unnest(array['F', 'M']) g limit 50) f;
create function pg_temp.newcomers(p_count int) returns jsonb
language sql immutable as $$
  select jsonb_agg(jsonb_build_object('index', i, 'name', 'Nouveau Numéro' || i, 'country', 'FRA',
    'slug', 'nouveau-3081-' || i, 'gender', 'M', 'team', false))
  from generate_series(0, p_count - 1) i
$$;
-- One men's marathon of that many entrants, all new.
create function pg_temp.marathon(p_count int) returns jsonb
language sql immutable as $$
  select jsonb_build_array(jsonb_build_object(
    'slug', null, 'new_slug', 'championnat-3081-marathon', 'discipline', 'Marathon', 'gender', 'M',
    'starts_at', '2099-06-28T08:00:00Z', 'lock_at', '2099-06-28T07:55:00Z', 'move', false,
    'remove', '[]'::jsonb,
    'entries', (select jsonb_agg(jsonb_build_object('new', i)) from generate_series(0, p_count - 1) i)))
$$;
grant execute on function pg_temp.marathon(int) to authenticated;
grant select on program to authenticated;
grant execute on function pg_temp.newcomers(int) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d3081000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
-- The limit of the role is set when a session opens: set here as the API has it.
set local statement_timeout = '8s';

select is(jsonb_array_length(events), 50, 'the program has 50 finals') from program;
select throws_ok(
  $$select admin_create_athletes(pg_temp.newcomers(1001), 'program_pdf')$$,
  '22023', null, 'more than 1,000 new athletes are refused');
select throws_ok(
  $$select admin_create_athletes(pg_temp.newcomers(101), 'start_list')$$,
  '22023', null, 'the other imports still stop at 100');
select is(
  admin_import_program('championnat-3081', (select events from program), pg_temp.newcomers(1000)),
  '{"created": 50, "updated": 0, "entries": 1000, "athletes": 1000}'::jsonb,
  'a championship of 1,000 new athletes is created in one import');
select is((select count(*)::int from admin_actions where payload ->> 'source' = 'program_pdf'
             and payload ->> 'created_athletes' = '1000'), 1,
  'its athletes are one line of the Historique');
select throws_ok(
  $$select admin_create_athletes('[{"index":0,"name":"NOUVEAU numero999","country":"FRA","gender":"M","slug":"bis-3081"}]')$$,
  '23505', null, 'one of them is not created again under another spelling');
select lives_ok($$select admin_undo_program_import('championnat-3081')$$,
  'the import is undone in one go');
select is((select count(*)::int from athletes where slug like 'nouveau-3081-%'), 0,
  'and its athletes leave with it');

select lives_ok(
  $$select admin_import_program('championnat-3081', pg_temp.marathon(90), pg_temp.newcomers(90))$$,
  'a marathon of 90 entrants is created (#3346)');
select admin_undo_program_import('championnat-3081');
select throws_ok(
  $$select admin_import_program('championnat-3081', pg_temp.marathon(201), pg_temp.newcomers(201))$$,
  '22023', 'invalid program', 'a final of more than 200 entrants is refused');
select is(
  admin_import_program('championnat-3081', pg_temp.marathon(200), pg_temp.newcomers(200)) -> 'entries',
  '200'::jsonb, 'a final of 200 entrants is the most');

select * from finish();
rollback;
