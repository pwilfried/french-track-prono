-- pgTAP: a page or an item taken away gives back the records its marks had replaced (#2798): those
-- of our results, those typed by the admin, and the results entered since the reading. A result the
-- admin had set aside by hand stays aside. Follows forgotten_waiting_marks.test.sql (#2786).
-- Rolled back at the end.
begin;
select plan(32);

insert into auth.users (id, email) values
  ('27980000-0000-0000-0000-000000000001', 'records-back@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('27980000-0000-0000-0000-000000000001', 'Admin Retour', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"27980000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('27980000-aaaa-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('27980000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does, with this athlete alone on it: the result
-- of the previous athlete goes, so each one is played to the end before the next.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), jsonb_build_array(jsonb_build_object(
     'athlete_id', pg_temp.athlete(p_athlete), 'place', 1, 'mark', p_mark))) $$;
-- The PB read on the page, then on the item, of the athlete.
create function pg_temp.read_wa(p_athlete int, p_mark text) returns void language sql as
$$ select admin_wa_save_record(pg_temp.athlete(p_athlete), (27980000 + p_athlete)::text, '100 m',
     'pr', 'outdoor', p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu') $$;
create function pg_temp.read_wikidata(p_athlete int, p_mark text) returns void language sql as
$$ select admin_wikidata_save_record(pg_temp.athlete(p_athlete), 'Q' || 27980000 + p_athlete,
     '100 m', p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu') $$;
-- The PB typed by the admin; null clears it.
create function pg_temp.type_pb(p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_athlete_record(pg_temp.athlete(p_athlete), '100 m', 'pr', p_mark,
     p_mark::numeric, '2027-05-01') $$;
create function pg_temp.take(p_athlete int) returns void language sql as
$$ select admin_settle_record_gap(pg_temp.athlete(p_athlete), '100 m', 'pr', 'take') $$;
create function pg_temp.unlink_wa(p_athlete int) returns void language sql as
$$ select admin_unlink_athlete_world_athletics(pg_temp.athlete(p_athlete)) $$;
create function pg_temp.unlink_wikidata(p_athlete int) returns void language sql as
$$ select admin_unlink_athlete_wikidata(pg_temp.athlete(p_athlete)) $$;
create function pg_temp.pb(n int) returns text language sql as
$$ select concat_ws(' ', mark, source, case when verified then 'verified' end)
   from athlete_records where athlete_id = pg_temp.athlete(n) and kind = 'pr' $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id,
                      world_athletics_status, wikidata_id, wikidata_status)
select pg_temp.athlete(n), 'record-back-' || n, 'Fictive ' || n, 'FRA', 'F',
       (27980000 + n)::text, 'linked', 'Q' || 27980000 + n, 'linked'
from generate_series(1, 20) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue) values
  ('27980000-cccc-0000-0000-000000000001', 'records-back', 'Meeting Retour', '2027-06-01',
   '2027-06-02', 'outdoor');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), '27980000-cccc-0000-0000-000000000001', 'records-back-' || n, '100 m', 'F',
       at, at
from (values (1, timestamptz '2027-06-01 18:00Z'), (2, '2027-06-02 18:00Z')) e(n, at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 2) e, generate_series(1, 20) a;

-- 1 to 3: a page read over our result, then the three gestures of the admin.
select pg_temp.sheet(1, 1, '10.92');
select pg_temp.read_wa(1, '10.80');
select is(pg_temp.pb(1), '10.80 world_athletics', 'the better mark read holds the record');
select pg_temp.unlink_wa(1);
select is(pg_temp.pb(1), '10.92 results', 'unlinking the page gives the record of our result back');
select pg_temp.sheet(1, 1, '10.95');
select is(pg_temp.pb(1), '10.95 results', 'which still follows the corrections of its sheet');
select pg_temp.sheet(1, 2, '10.92');
select pg_temp.read_wa(2, '10.80');
select admin_link_athlete_world_athletics(pg_temp.athlete(2), '27989999');
select is(pg_temp.pb(2), '10.92 results', 'so does linking another page');
select pg_temp.sheet(1, 3, '10.92');
select pg_temp.read_wa(3, '10.80');
select admin_mark_athlete_absent_from_world_athletics(pg_temp.athlete(3));
select is(pg_temp.pb(3), '10.92 results', 'so does saying the athlete has no page');

-- 4 to 6: the same with Wikidata.
select pg_temp.sheet(1, 4, '10.92');
select pg_temp.read_wikidata(4, '10.80');
select pg_temp.unlink_wikidata(4);
select is(pg_temp.pb(4), '10.92 results', 'unlinking the item gives the record of our result back');
select pg_temp.sheet(1, 5, '10.92');
select pg_temp.read_wikidata(5, '10.80');
select admin_link_athlete_wikidata(pg_temp.athlete(5), 'Q27989999');
select is(pg_temp.pb(5), '10.92 results', 'so does linking another item');
select pg_temp.sheet(1, 6, '10.92');
select pg_temp.read_wikidata(6, '10.80');
select admin_mark_athlete_absent_from_wikidata(pg_temp.athlete(6));
select is(pg_temp.pb(6), '10.92 results', 'so does saying the athlete has no item');

-- 7: the item linked by the « safe links » batch, then the batch undone.
update athletes set wikidata_id = null, wikidata_status = 'to_review' where id = pg_temp.athlete(7);
insert into athlete_wikidata_candidates (athlete_id, wikidata_id, label, country_code)
values (pg_temp.athlete(7), 'Q27980007', 'Fictive 7', 'FRA');
create temp table batch as select * from admin_link_safe_wikidata(jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.athlete(7), 'wikidata_id', 'Q27980007')));
select pg_temp.sheet(1, 7, '10.92');
select pg_temp.read_wikidata(7, '10.80');
select admin_undo_safe_wikidata_links(batch) from batch;
select is(pg_temp.pb(7), '10.92 results', 'undoing a batch of links gives it back too');

-- 8: a typed record given up for the mark read.
select pg_temp.type_pb(8, '10.90');
select pg_temp.read_wa(8, '10.80');
select pg_temp.take(8);
select pg_temp.unlink_wa(8);
select is(pg_temp.pb(8), '10.90 admin verified', 'the typed record comes back, protected again');

-- 9: the same, with a mistake of ours above the mark taken.
select pg_temp.type_pb(9, '10.90');
select pg_temp.read_wa(9, '10.80');
select pg_temp.take(9);
select pg_temp.sheet(1, 9, '10.12');
select pg_temp.unlink_wa(9);
select pg_temp.sheet(1, 9, '10.95');
select is(pg_temp.pb(9), '10.90 admin verified', 'nor is it lost under a result corrected later');

-- 10: a slower result entered after the reading, under a mistake.
select pg_temp.read_wa(10, '10.80');
select pg_temp.sheet(1, 10, '10.85');
select pg_temp.sheet(2, 10, '10.12');
select pg_temp.unlink_wa(10);
select is(pg_temp.pb(10), '10.12 results', 'the mistake holds the record until it is corrected');
select pg_temp.sheet(2, 10, '10.92');
select is(pg_temp.pb(10), '10.85 results', 'then the result the page was hiding comes out');

-- 11: the same without a mistake.
select pg_temp.read_wa(11, '10.80');
select pg_temp.sheet(1, 11, '10.85');
select pg_temp.unlink_wa(11);
select is(pg_temp.pb(11), '10.85 results', 'a result entered since the reading counts');

-- 12: our result corrected while the page held the record.
select pg_temp.sheet(1, 12, '10.92');
select pg_temp.read_wa(12, '10.80');
select pg_temp.sheet(1, 12, '10.97');
select pg_temp.unlink_wa(12);
select is(pg_temp.pb(12), '10.97 results', 'the corrected mark comes back, not the first one');

-- 13 and 14: a result set aside by hand, by a typed record then by an empty one.
select pg_temp.sheet(1, 13, '10.70');
select pg_temp.type_pb(13, '10.90');
select pg_temp.read_wa(13, '10.80');
select pg_temp.take(13);
select pg_temp.unlink_wa(13);
select is(pg_temp.pb(13), '10.90 admin verified', 'a result set aside for a typed record stays aside');
select pg_temp.sheet(1, 14, '10.70');
select pg_temp.type_pb(14, null);
select pg_temp.read_wa(14, '10.80');
select pg_temp.unlink_wa(14);
select is(pg_temp.pb(14), null, 'a result whose record was cleared stays aside');

-- 15: read again with another mark, the page still knows what it replaced first.
select pg_temp.sheet(1, 15, '10.92');
select pg_temp.read_wa(15, '10.80');
select pg_temp.read_wa(15, '10.78');
select pg_temp.unlink_wa(15);
select is(pg_temp.pb(15), '10.92 results', 'a second reading does not lose the record replaced');

-- 16 and 17: the item, then the page, over our result.
select pg_temp.sheet(1, 16, '10.92');
select pg_temp.read_wikidata(16, '10.85');
select pg_temp.read_wa(16, '10.80');
select pg_temp.unlink_wa(16);
select is(pg_temp.pb(16), '10.85 wikidata', 'without the page, the mark of the item comes back');
select pg_temp.unlink_wikidata(16);
select is(pg_temp.pb(16), '10.92 results', 'then our result');
select pg_temp.sheet(1, 17, '10.92');
select pg_temp.read_wikidata(17, '10.85');
select pg_temp.read_wa(17, '10.80');
select pg_temp.unlink_wikidata(17);
select pg_temp.unlink_wa(17);
select is(pg_temp.pb(17), '10.92 results', 'the item taken away first does not come out');

-- 18: our result, the page, then a mistake above both.
select pg_temp.sheet(1, 18, '10.92');
select pg_temp.read_wa(18, '10.80');
select pg_temp.sheet(2, 18, '10.12');
select pg_temp.unlink_wa(18);
select pg_temp.sheet(2, 18, '10.95');
select is(pg_temp.pb(18), '10.92 results', 'our first result comes out from under the mistake');

-- 19: the page read during a mistake, over the mark of the item that waited there.
select pg_temp.read_wikidata(19, '10.85');
select pg_temp.sheet(1, 19, '10.12');
select pg_temp.read_wa(19, '10.80');
select pg_temp.unlink_wa(19);
select pg_temp.sheet(1, 19, '10.92');
select is(pg_temp.pb(19), '10.85 wikidata', 'the mark of the item waits again under the mistake');

-- 20: a typed record waiting again under our result is protected from the readings.
select pg_temp.type_pb(20, '10.90');
select pg_temp.read_wa(20, '10.80');
select pg_temp.take(20);
select pg_temp.sheet(1, 20, '10.12');
select pg_temp.unlink_wa(20);
select pg_temp.read_wikidata(20, '10.05');
select is(pg_temp.pb(20), '10.12 results verified', 'a reading does not replace it');

-- Rights: what puts the records back is for the functions of the admin only.
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot call ' || f)
from unnest(array['anon', 'authenticated']) r,
     unnest(array['private.put_record_back(uuid, text, text, text, jsonb)',
                  'private.kept_record(athlete_records)',
                  'private.before_reading(athlete_records, text)',
                  'private.before_without_source(jsonb, text, boolean)']) f;

select * from finish();
rollback;
