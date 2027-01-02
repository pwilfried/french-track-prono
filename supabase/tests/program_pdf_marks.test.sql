-- pgTAP (#2921): the PB and SB of a start list PDF go to the file of its athletes, never over a
-- better mark, and « Tout annuler » gives the files back.
begin;
select plan(43);

insert into auth.users (id, email) values
  ('d2921000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2921000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2921000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2921000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2921000-0000-0000-0000-000000000002';
insert into competitions (slug, name, starts_on, ends_on, is_draft)
values ('marks-meet-2099', 'Meeting marques', '2099-06-28', '2099-06-28', true);
insert into athletes (slug, name, country_code, gender)
values ('connu-marques', 'Connu Marques', 'FRA', 'M');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, verified, source)
select id, '100 m', k.kind, k.mark, k.value, k.day, true, 'admin'
from athletes, (values ('pr', '10.20', 10.20, null::date), ('sb', '10.60', 10.60, null)) k (kind, mark, value, day)
where slug = 'connu-marques';

-- One final of 100 m: a known athlete and a new one, each with these marks.
create function pg_temp.import(p_known jsonb, p_new jsonb default '[]') returns jsonb
language sql as $$
  select admin_import_program('marks-meet-2099',
    jsonb_build_array(jsonb_build_object(
      'slug', null, 'new_slug', 'marks-meet-2099-m-100-m', 'discipline', '100 m', 'gender', 'M',
      'starts_at', '2099-06-28T18:00:00Z', 'lock_at', '2099-06-28T17:55:00Z',
      'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(
        jsonb_build_object('athlete_id', (select id from athletes where slug = 'connu-marques'),
                           'marks', p_known),
        jsonb_build_object('new', 0, 'marks', p_new)))),
    jsonb_build_array(jsonb_build_object('index', 0, 'name', 'Nouvelle Marque', 'country', 'FRA',
                                         'slug', 'nouvelle-marque', 'gender', 'M', 'team', false)))
$$;
grant execute on function pg_temp.import(jsonb, jsonb) to authenticated;
create function pg_temp.marks(p_slug text) returns text[] language sql stable as $$
  select array_agg(r.kind || ' ' || r.mark || ' ' || r.source order by r.kind)
  from athlete_records r join athletes a on a.id = r.athlete_id where a.slug = p_slug
$$;
grant execute on function pg_temp.marks(text) to authenticated;

select ok(not has_function_privilege('authenticated',
  'private.save_start_list_mark(uuid, uuid, jsonb)', 'execute'),
  'nobody writes a mark of a start list directly');
select ok(not has_function_privilege('anon',
  'private.save_start_list_mark(uuid, uuid, jsonb)', 'execute'),
  'a visitor does not either');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2921000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"10.40"}]')$$, '42501', null,
  'a player cannot write a mark through an import');

select set_config('request.jwt.claims',
  '{"sub":"d2921000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select pg_temp.import('[{"kind":"wr","mark":"10.40"}]')$$, '22023', null,
  'a world record is refused');
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"vite"}]')$$, '22023', null,
  'a mark that cannot be read is refused');
select throws_ok($$select pg_temp.import('[{"kind":"sb","mark":"2.10"}]')$$, '22023', null,
  'a mark out of the plausible ones is refused');
select throws_ok($$select pg_temp.import('{"kind":"sb","mark":"10.40"}')$$, '22023', null,
  'marks that are not a list are refused');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.60 admin'],
  'a refused import leaves the file as it was');

select lives_ok($$select pg_temp.import(
  '[{"kind":"pr","mark":"10.30"},{"kind":"sb","mark":"10.40"}]',
  '[{"kind":"pr","mark":"10.50"},{"kind":"sb","mark":"10.70"}]')$$,
  'an admin imports a program with marks');
select is(pg_temp.marks('nouvelle-marque'), array['pr 10.50 start_list', 'sb 10.70 start_list'],
  'the athlete created has the PB and SB of the PDF');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.40 start_list'],
  'a better SB replaces the one on file, a PB that is not better never does');
select is((select verified from athlete_records r join athletes a on a.id = r.athlete_id
           where a.slug = 'connu-marques' and r.kind = 'sb'), true,
  'a mark the admin protects stays protected');
select lives_ok($$select admin_undo_program_import('marks-meet-2099')$$, 'an admin undoes it all');
select is((select count(*)::int from athletes where slug = 'nouvelle-marque'), 0,
  'the athlete created goes, marks included');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.60 admin'],
  'the file of the known athlete has its own marks again');

-- An SB of a past year is no longer one.
reset role;
update athlete_records set record_date = '2020-06-01'
where kind = 'sb' and athlete_id = (select id from athletes where slug = 'connu-marques');
set local role authenticated;
select lives_ok($$select pg_temp.import('[{"kind":"sb","mark":"10.90"}]',
  '[{"kind":"pr","mark":"10.50"}]')$$, 'an admin imports the program again');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.90 start_list'],
  'an SB of a past year is replaced, even by a slower one');

-- Corrected by hand since: the undo does not touch it.
select lives_ok($$select admin_set_athlete_record(
  (select id from athletes where slug = 'connu-marques'), '100 m', 'sb', '10.85', 10.85, null)$$,
  'an admin corrects the SB by hand');
select lives_ok($$select admin_undo_program_import('marks-meet-2099')$$,
  'an admin undoes the second import');
select is(pg_temp.marks('connu-marques'), array['pr 10.20 admin', 'sb 10.85 admin'],
  'the mark corrected since stays');

-- #3342: an indoor championship writes indoor records, an SB ends with its year, and a source read
-- later replaces a mark of the PDF only by one that is not worse.
reset role;
insert into competitions (slug, name, starts_on, ends_on, is_draft, venue) values
  ('marks-indoor-2099', 'Championnat en salle', '2099-03-04', '2099-03-07', true, 'indoor'),
  ('marks-past', 'Meeting passé', '2020-06-28', '2020-06-28', true, 'outdoor');
insert into athletes (slug, name, country_code, gender, wikidata_id, wikidata_status) values
  ('salle-marques', 'Salle Marques', 'FRA', 'M', null, 'unknown'),
  ('source-marques', 'Source Marques', 'FRA', 'M', 'Q2921', 'linked');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source)
select id, '100 m', 'pr', '10.20', 10.20, 'admin' from athletes where slug = 'salle-marques';

-- One final of 100 m with one known athlete.
create function pg_temp.import_one(p_competition text, p_athlete text, p_marks jsonb, p_start text)
returns jsonb language sql as $$
  select admin_import_program(p_competition,
    jsonb_build_array(jsonb_build_object(
      'slug', null, 'new_slug', p_competition || '-m-100-m', 'discipline', '100 m', 'gender', 'M',
      'starts_at', p_start, 'lock_at', p_start, 'move', false, 'remove', '[]'::jsonb,
      'entries', jsonb_build_array(jsonb_build_object(
        'athlete_id', (select id from athletes where slug = p_athlete), 'marks', p_marks)))),
    '[]')
$$;
create function pg_temp.files(p_slug text) returns text[] language sql stable as $$
  select array_agg(r.surface || ' ' || r.kind || ' ' || r.mark || ' ' || r.source
                   order by r.surface, r.kind)
  from athlete_records r join athletes a on a.id = r.athlete_id where a.slug = p_slug
$$;
create function pg_temp.sb_day(p_slug text) returns date language sql stable as $$
  select r.record_date from athlete_records r join athletes a on a.id = r.athlete_id
  where a.slug = p_slug and r.kind = 'sb' and r.surface = 'outdoor'
$$;
-- A result of the athlete at a published meeting on this day.
create function pg_temp.result(p_slug text, p_day date, p_mark text) returns void
language plpgsql as $$
declare
  v_competition uuid;
  v_event uuid;
begin
  insert into competitions (slug, name, starts_on, ends_on)
  values ('marks-result-' || p_day, 'Meeting ' || p_day, p_day, p_day) returning id into v_competition;
  insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
  values (v_competition, 'marks-result-' || p_day, '100 m', 'M', 'final',
          p_day + time '12:00', p_day + time '12:00') returning id into v_event;
  perform private.apply_result_to_records((select id from athletes where slug = p_slug), v_event,
                                          p_mark, array['sb']);
end $$;
grant execute on function pg_temp.import_one(text, text, jsonb, text) to authenticated;
grant execute on function pg_temp.files(text) to authenticated;

set local role authenticated;
select lives_ok($$select pg_temp.import_one('marks-indoor-2099', 'salle-marques',
  '[{"kind":"pr","mark":"10.10"},{"kind":"sb","mark":"10.30"}]', '2099-03-04T18:00:00Z')$$,
  'an admin imports the program of an indoor championship');
select is(pg_temp.files('salle-marques'),
  array['indoor pr 10.10 start_list', 'indoor sb 10.30 start_list', 'outdoor pr 10.20 admin'],
  'its marks are indoor ones, the outdoor PB stays');
select lives_ok($$select admin_undo_program_import('marks-indoor-2099')$$, 'an admin undoes it');
select is(pg_temp.files('salle-marques'), array['outdoor pr 10.20 admin'],
  'the indoor marks go, the outdoor PB stays');

-- An SB is the one of the season of the PDF.
select lives_ok($$select pg_temp.import_one('marks-meet-2099', 'salle-marques',
  '[{"kind":"sb","mark":"10.40"}]', '2099-06-28T18:00:00Z')$$, 'an admin imports an SB');
reset role;
select is(pg_temp.sb_day('salle-marques'), private.paris_today(),
  'an SB read before the final is dated the day it was read');
select lives_ok($$select pg_temp.result('salle-marques', private.paris_today(), '10.50')$$,
  'a slower result comes the same year');
select is(pg_temp.files('salle-marques'),
  array['outdoor pr 10.20 admin', 'outdoor sb 10.40 start_list'], 'the SB of the PDF stays');
select lives_ok($$select pg_temp.result('salle-marques',
  make_date(extract(year from private.paris_today())::int + 1, 6, 1), '10.60')$$,
  'a slower result comes the next year');
select is(pg_temp.files('salle-marques'),
  array['outdoor pr 10.20 admin', 'outdoor sb 10.60 results'], 'it is the SB of the new season');

-- The program of a past meeting, given late.
set local role authenticated;
select lives_ok($$select pg_temp.import_one('marks-past', 'source-marques',
  '[{"kind":"pr","mark":"10.10"},{"kind":"sb","mark":"10.45"}]', '2020-06-28T18:00:00Z')$$,
  'an admin imports the program of a past meeting');
reset role;
select is(pg_temp.sb_day('source-marques'), '2020-06-28'::date,
  'its SB is the one of the year of the meeting');
set local role authenticated;
select lives_ok($$select admin_undo_program_import('marks-past')$$, 'an admin undoes it too');
reset role;
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, record_date, source)
select id, '100 m', 'sb', '10.90', 10.90, private.paris_today(), 'results'
from athletes where slug = 'source-marques';
set local role authenticated;
select lives_ok($$select pg_temp.import_one('marks-past', 'source-marques',
  '[{"kind":"pr","mark":"10.10"},{"kind":"sb","mark":"10.45"}]', '2020-06-28T18:00:00Z')$$,
  'an admin imports it again, with an SB of this year on file');
select is(pg_temp.files('source-marques'),
  array['outdoor pr 10.10 start_list', 'outdoor sb 10.90 results'],
  'a better SB of a past year does not replace the one of this year');

-- Wikidata and World Athletics read a PB.
create function pg_temp.wikidata(p_mark text) returns boolean language sql as $$
  select admin_wikidata_save_record((select id from athletes where slug = 'source-marques'),
    'Q2921', '100 m', p_mark, p_mark::numeric, '2015-06-01', 'Lyon')
$$;
select is(pg_temp.wikidata('10.60'), false, 'a worse PB of Wikidata is not written');
select is(pg_temp.files('source-marques'),
  array['outdoor pr 10.10 start_list', 'outdoor sb 10.90 results'], 'the PB of the PDF stays');
select is(pg_temp.wikidata('10.00'), true, 'a better PB of Wikidata is written');
select is(pg_temp.files('source-marques'),
  array['outdoor pr 10.00 wikidata', 'outdoor sb 10.90 results'], 'it replaces the one of the PDF');
reset role;
select is(private.wa_mark_replaces('100 m', 'pr', 'start_list', 10.10, null, 10.60, '2015-06-01'),
  false, 'a worse PB of World Athletics does not replace the one of a PDF');
select is(private.wa_mark_replaces('100 m', 'pr', 'start_list', 10.10, null, 10.10, '2015-06-01'),
  true, 'the same PB does: it comes with its date and place');
select is(private.wa_mark_replaces('100 m', 'pr', 'results', 10.10, '2026-06-01', 10.10, '2015-06-01'),
  false, 'the same PB never replaces the one of a result');
select is(private.wa_mark_replaces('100 m', 'sb', 'start_list', 10.10, '2026-06-01', 10.60, '2027-06-01'),
  true, 'an SB of a new season does, even a slower one');

select * from finish();
rollback;
