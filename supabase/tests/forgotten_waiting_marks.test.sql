-- pgTAP: a mark waiting under one of our results goes with the page it was read on (#2786). The
-- admin takes the link away, sets another one or says « absent »: the correction of the result no
-- longer gives the athlete the record of someone else. The same for Wikidata. Follows
-- hidden_record_marks.test.sql (#2765). Rolled back at the end.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('27860000-0000-0000-0000-000000000001', 'forgotten-marks@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('27860000-0000-0000-0000-000000000001', 'Admin Oubli', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"27860000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('27860000-aaaa-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of the event, sent as the back-office does, with this athlete alone on it.
create function pg_temp.sheet(p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_performances('27860000-eeee-0000-0000-000000000001', jsonb_build_array(
     jsonb_build_object('athlete_id', pg_temp.athlete(p_athlete), 'place', 1, 'mark', p_mark))) $$;
-- The PB and the SB read on the World Athletics page of the athlete, both 10.80.
create function pg_temp.read_wa(p_athlete int) returns void language sql as
$$ select admin_wa_save_record(pg_temp.athlete(p_athlete), '2786000' || p_athlete, '100 m', kind,
     'outdoor', '10.80', 10.80, '2027-05-20', 'Meeting Lu') from unnest(array['pr', 'sb']) kind $$;
-- The PB read on the Wikidata item of the athlete, 10.80.
create function pg_temp.read_wikidata(p_athlete int) returns void language sql as
$$ select admin_wikidata_save_record(pg_temp.athlete(p_athlete), 'Q2786000' || p_athlete, '100 m',
     '10.80', 10.80, '2027-05-20', 'Meeting Lu') $$;
create function pg_temp.marks(n int) returns text language sql as
$$ select string_agg(kind || ' ' || mark || ' ' || source, ', ' order by kind)
   from athlete_records where athlete_id = pg_temp.athlete(n) $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id,
                      world_athletics_status, wikidata_id, wikidata_status)
select pg_temp.athlete(n), 'forgotten-mark-' || n, 'Fictive ' || n, 'FRA', 'F', '2786000' || n,
       'linked', 'Q2786000' || n, 'linked'
from generate_series(1, 9) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue) values
  ('27860000-cccc-0000-0000-000000000001', 'forgotten-marks', 'Meeting Oubli', '2027-06-01',
   '2027-06-01', 'outdoor');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('27860000-eeee-0000-0000-000000000001', '27860000-cccc-0000-0000-000000000001',
   'forgotten-marks-1', '100 m', 'F', '2027-06-01 18:00Z', '2027-06-01 18:00Z');
insert into entries (event_id, athlete_id)
select '27860000-eeee-0000-0000-000000000001', pg_temp.athlete(n) from generate_series(1, 9) n;

-- 1: read while the wrong mark holds the record.
select pg_temp.sheet(1, '10.12');
select pg_temp.read_wa(1);
select admin_unlink_athlete_world_athletics(pg_temp.athlete(1));
select is(pg_temp.marks(1), 'pr 10.12 results, sb 10.12 results',
  'unlinking leaves the records our result holds');
select pg_temp.sheet(1, '10.92');
select is(pg_temp.marks(1), 'pr 10.92 results, sb 10.92 results',
  'a mark read during the mistake does not come out once the page is unlinked');

-- 2: read before the wrong mark.
select pg_temp.read_wa(2);
select pg_temp.sheet(2, '10.12');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(2));
select pg_temp.sheet(2, '10.92');
select is(pg_temp.marks(2), 'pr 10.92 results, sb 10.92 results',
  'nor does a mark read before the mistake');

-- 3 and 4: the two other gestures of the admin.
select pg_temp.sheet(3, '10.12');
select pg_temp.read_wa(3);
select admin_link_athlete_world_athletics(pg_temp.athlete(3), '27869999');
select pg_temp.sheet(3, '10.92');
select is(pg_temp.marks(3), 'pr 10.92 results, sb 10.92 results',
  'linking another page forgets the mark of the first one');
select pg_temp.sheet(4, '10.12');
select pg_temp.read_wa(4);
select admin_mark_athlete_absent_from_world_athletics(pg_temp.athlete(4));
select pg_temp.sheet(4, '10.92');
select is(pg_temp.marks(4), 'pr 10.92 results, sb 10.92 results',
  'so does saying the athlete has no page');

-- 5: the result withdrawn instead of corrected.
select pg_temp.read_wa(5);
select pg_temp.sheet(5, '10.12');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(5));
select pg_temp.sheet(5, null);
select is(pg_temp.marks(5), null, 'a result withdrawn leaves no record of the unlinked page');

-- 6 to 8: Wikidata, whose PB waits only when it was read before our result.
select pg_temp.read_wikidata(6);
select pg_temp.sheet(6, '10.12');
select admin_unlink_athlete_wikidata(pg_temp.athlete(6));
select pg_temp.sheet(6, '10.92');
select is(pg_temp.marks(6), 'pr 10.92 results, sb 10.92 results',
  'unlinking the Wikidata item forgets its waiting mark');
select pg_temp.read_wikidata(7);
select pg_temp.sheet(7, '10.12');
select admin_link_athlete_wikidata(pg_temp.athlete(7), 'Q27869999');
select pg_temp.sheet(7, '10.92');
select is(pg_temp.marks(7), 'pr 10.92 results, sb 10.92 results',
  'linking another item forgets it too');
select pg_temp.read_wikidata(8);
select pg_temp.sheet(8, '10.12');
select admin_mark_athlete_absent_from_wikidata(pg_temp.athlete(8));
select pg_temp.sheet(8, '10.92');
select is(pg_temp.marks(8), 'pr 10.92 results, sb 10.92 results',
  'so does saying the athlete has no item');

-- 9: a waiting mark of the other source, still linked, stays.
select pg_temp.read_wa(9);
select pg_temp.sheet(9, '10.12');
select admin_unlink_athlete_wikidata(pg_temp.athlete(9));
select pg_temp.sheet(9, '10.92');
select is(pg_temp.marks(9), 'pr 10.80 world_athletics, sb 10.80 world_athletics',
  'unlinking Wikidata keeps the waiting mark of World Athletics');

-- Rights: the clean-up is for the functions of the admin only.
select ok(not has_function_privilege(r, 'private.forget_read_records(uuid, text)', 'execute'),
          r || ' cannot forget the records of a source')
from unnest(array['anon', 'authenticated']) r;

select * from finish();
rollback;
