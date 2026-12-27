-- pgTAP: every mark of a results sheet reaches the PB and the SB of its athlete, whatever the place
-- (#2396), on the surface of the competition; a draft writes nothing before it is published, and a
-- corrected sheet follows #2304 for every place. Rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('23960000-0000-0000-0000-000000000001', 'sheet-records@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('23960000-0000-0000-0000-000000000001', 'Admin Fiche', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"23960000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('23960000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('23960000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does: athletes 1 to 3 on the podium without a
-- mark, then this athlete at this place; a null mark leaves them off the sheet.
create function pg_temp.sheet(p_event int, p_athlete int, p_place int, p_mark text,
                              p_records jsonb default '[]') returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), (
     select jsonb_agg(l) from (
       select jsonb_build_object('athlete_id', pg_temp.athlete(n), 'place', n) as l
       from generate_series(1, 3) n
       union all
       select jsonb_build_object('athlete_id', pg_temp.athlete(p_athlete), 'place', p_place,
                                 'mark', p_mark, 'records', p_records)
       where p_mark is not null) lines)) $$;
create function pg_temp.marks(n int, p_surface text default 'outdoor') returns text language sql as
$$ select string_agg(kind || ' ' || mark, ', ' order by kind) from athlete_records
   where athlete_id = pg_temp.athlete(n) and surface = p_surface $$;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'sheet-record-' || n, 'Fictive ' || n, 'FRA', 'F'
from generate_series(1, 9) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue, is_draft) values
  ('23960000-cccc-0000-0000-000000000001', 'sheet-records', 'Meeting Plein Air', '2027-06-01', '2027-06-03', 'outdoor', false),
  ('23960000-cccc-0000-0000-000000000002', 'sheet-records-hall', 'Meeting Salle', '2027-02-01', '2027-02-02', 'indoor', false),
  ('23960000-cccc-0000-0000-000000000003', 'sheet-records-draft', 'Meeting Brouillon', '2027-07-01', '2027-07-02', 'outdoor', true);
-- Events 1 to 3 outdoors, 4 and 5 indoors, 6 and 7 in the draft.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), ('23960000-cccc-0000-0000-00000000000' || c)::uuid, 'sheet-records-' || n,
       '100 m', 'F', at, at
from (values (1, 1, timestamptz '2027-06-01 18:00Z'), (2, 1, '2027-06-02 18:00Z'),
             (3, 1, '2027-06-03 18:00Z'), (4, 2, '2027-02-01 18:00Z'),
             (5, 2, '2027-02-02 18:00Z'), (6, 3, '2027-07-01 18:00Z'),
             (7, 3, '2027-07-02 18:00Z')) e(n, c, at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 7) e, generate_series(1, 9) a;
-- Athletes 4 to 9 have a PB of 2025 and an SB of May 2027, outdoors.
insert into athlete_records
  (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
select pg_temp.athlete(n), '100 m', v.* from generate_series(4, 9) n,
  (values ('pr', '10.85', 10.85, date '2025-07-01', 'Meeting Ancien', 'world_athletics'),
          ('sb', '10.90', 10.90, date '2027-05-01', null, 'admin')) v;

-- 4: off the podium.
select pg_temp.sheet(1, 4, 4, '10.80');
select is(pg_temp.marks(4), 'pr 10.80, sb 10.80', 'a fourth place that beats them is the PB and the SB');
select results_eq(
  $$select record_date, meeting_name, source from athlete_records
    where athlete_id = pg_temp.athlete(4) and kind = 'pr'$$,
  $$values (date '2027-06-01', 'Meeting Plein Air', 'results')$$,
  'the record of a fourth place names its day and its meeting');
select is(pg_temp.marks(1), null, 'a place without a mark gives no record');

-- The same sheet sent twice, then corrected.
select pg_temp.sheet(1, 4, 4, '10.80');
select is(pg_temp.marks(4), 'pr 10.80, sb 10.80', 'the same sheet sent twice changes nothing');
select pg_temp.sheet(1, 4, 4, '10.88');
select is(pg_temp.marks(4), 'pr 10.85, sb 10.88',
  'the correction of a fourth place gives the PB back and keeps the better SB');
select pg_temp.sheet(1, 4, 4, null);
select is(pg_temp.marks(4), 'pr 10.85, sb 10.90', 'an athlete taken off the sheet gets both back');

-- 5: a wrong mark hides a later good one, neither on the podium; the wrong sheet is sent twice.
select pg_temp.sheet(1, 5, 5, '10.12');
select pg_temp.sheet(2, 5, 6, '10.80');
select pg_temp.sheet(1, 5, 5, '10.12');
select is(pg_temp.marks(5), 'pr 10.12, sb 10.12', 'a wrong mark hides a later good one');
select pg_temp.sheet(1, 5, 5, '10.92');
select is(pg_temp.marks(5), 'pr 10.80, sb 10.80', 'the correction brings the hidden mark out');

-- 6: a correction that also moves the athlete on or off the podium.
select pg_temp.sheet(1, 6, 3, '10.12');
select pg_temp.sheet(1, 6, 4, '10.87');
select is(pg_temp.marks(6), 'pr 10.85, sb 10.87', 'corrected and moved off the podium, the new mark counts');
select pg_temp.sheet(1, 6, 3, '10.12');
select pg_temp.sheet(1, 6, 3, '10.86');
select is(pg_temp.marks(6), 'pr 10.85, sb 10.86', 'corrected on the podium, the new mark counts too');

-- 7: a PB or an SB ticked with a mark that beats neither.
select pg_temp.sheet(1, 7, 4, '10.99', '["pb", "sb"]');
select is(pg_temp.marks(7), 'pr 10.85, sb 10.90', 'a box ticked with a slower mark overwrites nothing');
select is((select records from event_performances
           where event_id = pg_temp.event(1) and athlete_id = pg_temp.athlete(7)),
  array['pb', 'sb'], 'the boxes ticked stay on the sheet');
-- An SB without a date: its year is unknown, a better mark still beats it.
update athlete_records set record_date = null where athlete_id = pg_temp.athlete(7) and kind = 'sb';
select pg_temp.sheet(2, 7, 4, '10.95');
select is(pg_temp.marks(7), 'pr 10.85, sb 10.90', 'a slower mark leaves an undated SB');
select pg_temp.sheet(3, 7, 4, '10.89');
select is(pg_temp.marks(7), 'pr 10.85, sb 10.89', 'a better mark replaces an undated SB');

-- 8: indoors, on the podium and off it.
select pg_temp.sheet(4, 8, 4, '10.50');
select is(pg_temp.marks(8, 'indoor'), 'pr 10.50, sb 10.50', 'an indoor meeting gives indoor records');
select is(pg_temp.marks(8), 'pr 10.85, sb 10.90', 'an indoor mark never touches the outdoor records');
select pg_temp.sheet(5, 8, 3, '10.60');
select pg_temp.sheet(1, 8, 4, '10.70');
select pg_temp.sheet(4, 8, 4, '10.99');
select is(pg_temp.marks(8, 'indoor'), 'pr 10.60, sb 10.60',
  'an indoor correction brings out the other indoor mark, not the better placed outdoor one');
select is(pg_temp.marks(8), 'pr 10.70, sb 10.70', 'an indoor correction leaves the outdoor records');

-- 9: a draft.
select pg_temp.sheet(6, 9, 4, '10.70');
select pg_temp.sheet(7, 9, 4, '10.80');
select is(pg_temp.marks(9), 'pr 10.85, sb 10.90', 'a draft writes no record');
select admin_publish_competition('sheet-records-draft');
select is(pg_temp.marks(9), 'pr 10.70, sb 10.70', 'publishing it writes the record of a fourth place');
select pg_temp.sheet(6, 9, 4, '10.95');
select is(pg_temp.marks(9), 'pr 10.80, sb 10.80',
  'corrected once published, the other mark of the draft comes out');
select pg_temp.sheet(7, 9, 4, '10.99');
select is(pg_temp.marks(9), 'pr 10.85, sb 10.90', 'both corrected, the first records come back');

-- 5 again: an athlete deleted with marks off the podium that hold a record.
select pg_temp.sheet(1, 5, 5, '10.12');
select lives_ok($$delete from athletes where id = pg_temp.athlete(5)$$,
  'an athlete with several marks off the podium can still be deleted');

-- Rights: nobody reads the marks of a draft through the view behind the records.
select ok(not has_table_privilege(r, 'private.event_marks', 'select'), r || ' cannot read the marks')
from unnest(array['anon', 'authenticated']) r;

select * from finish();
rollback;
