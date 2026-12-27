-- pgTAP: a true mark that arrives while a wrong one holds the record comes out once the wrong one is
-- corrected (#2765): a result corrected meanwhile, a record read on World Athletics meanwhile.
-- Follows corrected_result_records.test.sql (#2304). Rolled back at the end.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('27650000-0000-0000-0000-000000000001', 'hidden-marks@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('27650000-0000-0000-0000-000000000001', 'Admin Marques', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"27650000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('27650000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('27650000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does, with this athlete alone on it.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text, p_place int default 1)
returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), jsonb_build_array(jsonb_build_object(
     'athlete_id', pg_temp.athlete(p_athlete), 'place', p_place, 'mark', p_mark))) $$;
-- The PB and the SB read on World Athletics, both with this mark. True when one is written.
create function pg_temp.read(p_athlete int, p_mark text, p_surface text default 'outdoor')
returns boolean language sql as
$$ select bool_or(admin_wa_save_record(pg_temp.athlete(p_athlete), '2765000' || p_athlete, '100 m',
     kind, p_surface, p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu'))
   from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.marks(n int, p_surface text default 'outdoor') returns text language sql as
$$ select string_agg(kind || ' ' || mark, ', ' order by kind) from athlete_records
   where athlete_id = pg_temp.athlete(n) and surface = p_surface $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id, world_athletics_status)
select pg_temp.athlete(n), 'hidden-mark-' || n, 'Fictive ' || n, 'FRA', 'F', '2765000' || n, 'linked'
from generate_series(1, 8) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue) values
  ('27650000-cccc-0000-0000-000000000001', 'hidden-marks', 'Meeting Marques', '2027-06-01', '2027-06-03', 'outdoor'),
  ('27650000-cccc-0000-0000-000000000002', 'hidden-marks-hall', 'Meeting Salle', '2027-02-01', '2027-02-02', 'indoor');
-- Events 1 to 3 outdoors, 4 indoors.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), ('27650000-cccc-0000-0000-00000000000' || c)::uuid, 'hidden-marks-' || n,
       '100 m', 'F', at, at
from (values (1, 1, timestamptz '2027-06-01 18:00Z'), (2, 1, '2027-06-02 18:00Z'),
             (3, 1, '2027-06-03 18:00Z'), (4, 2, '2027-02-01 18:00Z')) e(n, c, at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 4) e, generate_series(1, 8) a;
-- Every athlete but the fourth and the sixth has a PB and an SB of 10.90, read on World Athletics.
insert into athlete_records
  (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
select pg_temp.athlete(n), '100 m', kind, '10.90', 10.90, date '2027-05-01', 'Meeting Ancien',
       'world_athletics'
from generate_series(1, 8) n, unnest(array['pr', 'sb']) kind
where n not in (4, 6);

-- 1: a result already entered is corrected while the wrong mark holds the record.
select pg_temp.sheet(1, 1, '10.95');
select pg_temp.sheet(2, 1, '10.12');
select pg_temp.sheet(1, 1, '10.70');
select is(pg_temp.marks(1), 'pr 10.12, sb 10.12', 'the wrong mark hides the corrected result');
select pg_temp.sheet(2, 1, '10.92');
select is(pg_temp.marks(1), 'pr 10.70, sb 10.70', 'its correction brings the corrected result out');
select pg_temp.sheet(1, 1, '10.95');
select is(pg_temp.marks(1), 'pr 10.90, sb 10.90', 'corrected in turn, that one gives the first records back');

-- 2: the same off the podium.
select pg_temp.sheet(1, 2, '10.95', 4);
select pg_temp.sheet(2, 2, '10.12', 5);
select pg_temp.sheet(1, 2, '10.70', 4);
select pg_temp.sheet(2, 2, '10.92', 5);
select is(pg_temp.marks(2), 'pr 10.70, sb 10.70', 'a corrected fourth place comes out too');

-- 3: World Athletics is read while the wrong mark holds the record.
select pg_temp.sheet(1, 3, '10.12');
select ok(not pg_temp.read(3, '10.80'), 'a slower mark read does not replace our result');
select is(pg_temp.marks(3), 'pr 10.12, sb 10.12', 'our result still holds both records');
select pg_temp.sheet(1, 3, '10.92');
select results_eq(
  $$select kind, mark, mark_value, record_date, meeting_name, verified, source, before_results
    from athlete_records where athlete_id = pg_temp.athlete(3) order by kind$$,
  $$select kind, '10.80', 10.80, date '2027-05-20', 'Meeting Lu', false, 'world_athletics', null::jsonb
    from unnest(array['pr', 'sb']) kind$$,
  'the correction gives the records read meanwhile, whole');

-- 4: the same without any record before the wrong mark.
select pg_temp.sheet(1, 4, '10.12');
select pg_temp.read(4, '10.80');
select pg_temp.sheet(1, 4, '10.92');
select is(pg_temp.marks(4), 'pr 10.80, sb 10.80', 'a first record read meanwhile is kept too');

-- 5: the admin overruled a result; sent again unchanged under the wrong mark, it stays overruled.
select pg_temp.sheet(1, 5, '10.50');
select admin_set_athlete_record(pg_temp.athlete(5), '100 m', kind, '10.85', 10.85, '2027-05-01')
from unnest(array['pr', 'sb']) kind;
select pg_temp.sheet(2, 5, '10.12');
select pg_temp.sheet(1, 5, '10.50');
select pg_temp.sheet(2, 5, '10.99');
select is(pg_temp.marks(5), 'pr 10.85, sb 10.85',
  'a result the admin had overruled does not come back when its sheet is sent again unchanged');

-- 6: under the wrong mark, a record drawn from a result before #2304 (no event kept): World
-- Athletics replaces it under the usual rule, a better mark or an SB of a later year.
insert into athlete_records
  (athlete_id, discipline, kind, mark, mark_value, record_date, source) values
  (pg_temp.athlete(6), '100 m', 'pr', '10.60', 10.60, '2026-07-01', 'results'),
  (pg_temp.athlete(6), '100 m', 'sb', '10.60', 10.60, '2026-07-01', 'results');
select pg_temp.sheet(1, 6, '10.12');
select pg_temp.read(6, '10.80');
select pg_temp.sheet(1, 6, '10.92');
select is(pg_temp.marks(6), 'pr 10.60, sb 10.80',
  'a slower mark read keeps the PB of our earlier result, and starts the SB of the year');

-- 7: the reading of one surface stays on it.
select pg_temp.sheet(4, 7, '10.12');
select pg_temp.sheet(1, 7, '10.13');
select pg_temp.read(7, '10.80');
select pg_temp.sheet(4, 7, null);
select is(pg_temp.marks(7, 'indoor'), null, 'an outdoor mark read gives no indoor record');
select pg_temp.sheet(1, 7, null);
select is(pg_temp.marks(7), 'pr 10.80, sb 10.80', 'it is kept for the outdoor ones');

-- Rights: only the script's function asks which record a reading replaces.
select ok(not has_function_privilege(r,
            'private.wa_mark_replaces(text, text, text, numeric, date, numeric, date)', 'execute'),
          r || ' cannot call the rule of the World Athletics marks')
from unnest(array['anon', 'authenticated']) r;

select * from finish();
rollback;
