-- pgTAP: a corrected result gives back the PB and SB its wrong mark had replaced (#2304). A record
-- of another source, or changed since, does not move. Rolled back at the end.
begin;
select plan(21);

insert into auth.users (id, email) values
  ('23040000-0000-0000-0000-000000000001', 'records-admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('23040000-0000-0000-0000-000000000001', 'Admin Records', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"23040000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('23040000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('23040000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does; a null mark is an empty sheet.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text) returns void language sql as
$$ select set_results(pg_temp.event(p_event), case when p_mark is null then '[]'::jsonb else
     jsonb_build_array(jsonb_build_object('athlete_id', pg_temp.athlete(p_athlete), 'rank', 1,
                                          'mark', p_mark)) end) $$;
create function pg_temp.marks(n int) returns text language sql as
$$ select string_agg(kind || ' ' || mark, ', ' order by kind) from athlete_records
   where athlete_id = pg_temp.athlete(n) $$;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'corrected-record-' || n, 'Fictive ' || n, 'FRA', 'F'
from generate_series(1, 8) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('23040000-cccc-0000-0000-000000000001', 'corrected-records', 'Meeting Records', '2027-06-01', '2027-06-03');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), '23040000-cccc-0000-0000-000000000001', 'corrected-records-' || n, '100 m',
       'F', at, at
from (select n, timestamptz '2027-06-01 18:00Z' + (n - 1) * interval '1 day' as at
      from generate_series(1, 3) n) e;
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 3) e, generate_series(1, 8) a;

-- Every athlete but the second has a PB read on World Athletics and an SB typed by the admin.
insert into athlete_records
  (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, verified, source)
select pg_temp.athlete(n), '100 m', v.* from generate_series(1, 8) n,
  (values ('pr', '10.85', 10.85, date '2025-07-01', 'Meeting Ancien', false, 'world_athletics'),
          ('sb', '10.90', 10.90, date '2027-05-01', null, true, 'admin')) v
where n <> 2;

-- 1: a wrong mark, then its correction.
select pg_temp.sheet(1, 1, '10.12');
select is(pg_temp.marks(1), 'pr 10.12, sb 10.12', 'the wrong mark becomes the PB and the SB');
select pg_temp.sheet(1, 1, '10.12');
select pg_temp.sheet(1, 1, '10.92');
select results_eq(
  $$select kind, mark, mark_value, record_date, meeting_name, verified, source from athlete_records
    where athlete_id = pg_temp.athlete(1) order by kind$$,
  $$values ('pr', '10.85', 10.85, date '2025-07-01', 'Meeting Ancien', false, 'world_athletics'),
           ('sb', '10.90', 10.90, date '2027-05-01', null, true, 'admin')$$,
  'the correction gives both records back as they were, even after the sheet was sent twice');
select pg_temp.sheet(1, 1, '10.88');
select is(pg_temp.marks(1), 'pr 10.85, sb 10.88', 'a correction that beats the SB only becomes the SB');
update results set mark = '10.95' where athlete_id = pg_temp.athlete(1);
select is(pg_temp.marks(1), 'pr 10.85, sb 10.90', 'a mark changed in place gives the record back too');

-- 2: no record before the wrong mark.
select pg_temp.sheet(1, 2, '10.12');
select pg_temp.sheet(1, 2, '10.92');
select is(pg_temp.marks(2), 'pr 10.92, sb 10.92', 'without an earlier record, the corrected mark is the record');
select pg_temp.sheet(1, 2, null);
select is(pg_temp.marks(2), null, 'a result taken away leaves no record behind');

-- 3: the records changed since the wrong mark.
select pg_temp.sheet(1, 3, '10.12');
select admin_set_athlete_record(pg_temp.athlete(3), '100 m', 'pr', '10.12', 10.12, '2024-01-01');
update athlete_records set mark = '10.80', mark_value = 10.80, source = 'world_athletics'
where athlete_id = pg_temp.athlete(3) and kind = 'sb';
select pg_temp.sheet(1, 3, '10.92');
select is(pg_temp.marks(3), 'pr 10.12, sb 10.80',
  'a record written since by another source stays, even with the same mark');

-- 4: a good result hidden by the wrong one.
select pg_temp.sheet(1, 4, '10.12');
select pg_temp.sheet(2, 4, '10.80');
select pg_temp.sheet(3, 4, '10.82');
select is(pg_temp.marks(4), 'pr 10.12, sb 10.12', 'the wrong mark hides a later good result');
select pg_temp.sheet(1, 4, '10.92');
select is(pg_temp.marks(4), 'pr 10.80, sb 10.80', 'the correction brings the hidden result out');
select pg_temp.sheet(2, 4, '10.99');
select is(pg_temp.marks(4), 'pr 10.82, sb 10.82', 'correcting that one too brings the next one out');
select pg_temp.sheet(3, 4, '10.95');
select is(pg_temp.marks(4), 'pr 10.85, sb 10.90', 'correcting the last one gives the first records back');

-- 5: two wrong marks, one over the other, corrected in the order they came.
select pg_temp.sheet(1, 5, '10.12');
select pg_temp.sheet(2, 5, '10.05');
select pg_temp.sheet(1, 5, '10.92');
select is(pg_temp.marks(5), 'pr 10.05, sb 10.05', 'a record set by another event does not move');
select pg_temp.sheet(2, 5, '10.99');
select is(pg_temp.marks(5), 'pr 10.85, sb 10.90', 'the first wrong mark does not come back');

-- 6: the admin typed a slower record over an earlier result: that result does not come back.
select pg_temp.sheet(1, 6, '10.50');
select admin_set_athlete_record(pg_temp.athlete(6), '100 m', 'pr', '10.85', 10.85, '2025-07-01');
select pg_temp.sheet(2, 6, '10.12');
select pg_temp.sheet(2, 6, '10.99');
select is(pg_temp.marks(6), 'pr 10.85, sb 10.50',
  'a result the admin had overruled does not come back; one that held the record does');

-- 7: a record already drawn from a result before the replaced one was kept: nothing to give back.
select pg_temp.sheet(1, 7, '10.12');
update athlete_records set result_event_id = null, before_results = null
where athlete_id = pg_temp.athlete(7);
select pg_temp.sheet(1, 7, '10.92');
select is(pg_temp.marks(7), 'pr 10.12, sb 10.12', 'a record of unknown origin does not move');

-- 8: another mark written over the record, as the merge of a duplicate athlete does.
select pg_temp.sheet(1, 8, '10.12');
update athlete_records set mark = '10.40', mark_value = 10.40 where athlete_id = pg_temp.athlete(8);
select pg_temp.sheet(1, 8, '10.92');
select is(pg_temp.marks(8), 'pr 10.40, sb 10.40', 'a record whose mark changed since does not move');

-- 2 again: an athlete deleted while two results hold a record nothing came before.
select pg_temp.sheet(1, 2, '10.12');
select pg_temp.sheet(2, 2, '10.30');
select lives_ok($$delete from athletes where id = pg_temp.athlete(2)$$,
  'an athlete with several results can still be deleted');

-- Rights: only the trigger runs these functions.
select ok(not has_function_privilege(r, 'private.apply_result_to_records(uuid, uuid, text, text[])', 'execute'),
          r || ' cannot draw a record from a result')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_function_privilege(r, 'private.undo_result_in_records(uuid, uuid, text)', 'execute'),
          r || ' cannot take a record back')
from unnest(array['anon', 'authenticated']) r;

select * from finish();
rollback;
