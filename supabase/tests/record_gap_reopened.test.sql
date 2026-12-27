-- pgTAP: reopening a gap never brings back a mark corrected since the admin took the value read
-- (#2766). Follows corrected_result_records.test.sql (#2304) and athlete_record_gaps.test.sql
-- (#1319). Nor does it lose a result entered since (#2788). Rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('27660000-0000-0000-0000-000000000001', 'reopened-gaps@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('27660000-0000-0000-0000-000000000001', 'Admin Rouvre', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"27660000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('27660000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('27660000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does, with this athlete alone on it.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), jsonb_build_array(jsonb_build_object(
     'athlete_id', pg_temp.athlete(p_athlete), 'place', 1, 'mark', p_mark))) $$;
-- World Athletics reads 10.80 for the PB and the SB.
create function pg_temp.read(n int) returns void language sql as
$$ select admin_wa_save_record(pg_temp.athlete(n), '2766000' || n, '100 m', kind, 'outdoor',
     '10.80', 10.80, '2027-05-20', 'Meeting Lu') from unnest(array['pr', 'sb']) kind $$;
-- The admin settles both gaps. True when both are.
create function pg_temp.settle(n int, p_choice text) returns boolean language sql as
$$ select bool_and(admin_settle_record_gap(pg_temp.athlete(n), '100 m', kind, p_choice))
   from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.records(n int) returns text language sql as
$$ select string_agg(concat_ws(' ', kind, mark, source, case when verified then 'verified' end),
                     ', ' order by kind)
   from athlete_records where athlete_id = pg_temp.athlete(n) $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id, world_athletics_status)
select pg_temp.athlete(n), 'reopened-gap-' || n, 'Fictive ' || n, 'FRA', 'F', '2766000' || n, 'linked'
from generate_series(1, 7) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('27660000-cccc-0000-0000-000000000001', 'reopened-gaps', 'Meeting Rouvert', '2027-06-01', '2027-06-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), '27660000-cccc-0000-0000-000000000001', 'reopened-gaps-' || n, '100 m', 'F', at, at
from (values (1, timestamptz '2027-06-01 18:00Z'), (2, '2027-06-02 18:00Z')) e(n, at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 2) e, generate_series(1, 7) a;

-- Every athlete: a PB and an SB of 10.90 typed by the admin, a result typed 10.12 by mistake, then
-- 10.80 read on World Athletics, which the admin takes.
select admin_set_athlete_record(pg_temp.athlete(n), '100 m', kind, '10.90', 10.90, '2027-05-01')
from generate_series(1, 7) n, unnest(array['pr', 'sb']) kind;
select pg_temp.sheet(1, 1, '10.12');
select pg_temp.read(1);
select ok(pg_temp.settle(1, 'take'), 'the admin takes the marks read');

-- 1: the result is corrected before the gap is opened again.
select pg_temp.sheet(1, 1, '10.92');
select is(pg_temp.records(1), 'pr 10.80 world_athletics, sb 10.80 world_athletics',
  'the correction leaves the marks taken');
select ok(pg_temp.settle(1, 'reopen'), 'the admin opens the gaps again');
select is(pg_temp.records(1), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'the records typed before the mistake come back, not the corrected mark');
select is((select count(*)::int from athlete_record_gaps
           where athlete_id = pg_temp.athlete(1) and settled is null and previous is null), 2,
  'both gaps are open');

-- 2: without a correction, the record replaced comes back, and still follows its result.
select pg_temp.sheet(1, 2, '10.12');
select pg_temp.read(2);
select pg_temp.settle(2, 'take');
select pg_temp.settle(2, 'reopen');
select is(pg_temp.records(2), 'pr 10.12 results verified, sb 10.12 results verified',
  'without a correction the record replaced comes back');
select pg_temp.sheet(1, 2, '10.92');
select is(pg_temp.records(2), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'corrected afterwards, it gives the typed records back');

-- 3: another result has beaten the mark taken meanwhile.
select pg_temp.sheet(1, 3, '10.12');
select pg_temp.read(3);
select pg_temp.settle(3, 'take');
select pg_temp.sheet(2, 3, '10.70');
select pg_temp.sheet(1, 3, '10.92');
select is(pg_temp.records(3), 'pr 10.70 results, sb 10.70 results', 'a true result beats the marks taken');
select pg_temp.settle(3, 'reopen');
select is(pg_temp.records(3), 'pr 10.70 results verified, sb 10.70 results verified',
  'opened again, the true result entered since still counts');

-- 4: a better result entered since the admin took the marks read stays (#2788).
select pg_temp.read(4);
select pg_temp.settle(4, 'take');
select pg_temp.sheet(1, 4, '10.70');
select pg_temp.settle(4, 'reopen');
select is(pg_temp.records(4), 'pr 10.70 results verified, sb 10.70 results verified',
  'a better result entered since is not lost');
select pg_temp.sheet(1, 4, '10.95');
select is(pg_temp.records(4), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'corrected afterwards, it gives the typed records back');

-- 5: two results entered since, the second one better than the typed records only.
select pg_temp.read(5);
select pg_temp.settle(5, 'take');
select pg_temp.sheet(1, 5, '10.70');
select pg_temp.sheet(2, 5, '10.85');
select pg_temp.settle(5, 'reopen');
select pg_temp.sheet(1, 5, '10.95');
select is(pg_temp.records(5), 'pr 10.85 results verified, sb 10.85 results verified',
  'the best one corrected, the other entered since comes out');

-- 6: a result the admin had set aside by hand before the marks were taken.
select pg_temp.sheet(1, 6, '10.70');
select admin_set_athlete_record(pg_temp.athlete(6), '100 m', kind, '10.90', 10.90, '2027-05-01')
from unnest(array['pr', 'sb']) kind;
select pg_temp.read(6);
select pg_temp.settle(6, 'take');
select pg_temp.settle(6, 'reopen');
select is(pg_temp.records(6), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'a result set aside by hand before does not come back');
select pg_temp.settle(6, 'take');
select pg_temp.sheet(2, 6, '10.75');
select pg_temp.settle(6, 'reopen');
select is(pg_temp.records(6), 'pr 10.75 results verified, sb 10.75 results verified',
  'nor does it when another result entered since comes out');

-- 7: the record replaced is a result of ours, still true; a better one was entered since.
select pg_temp.sheet(1, 7, '10.85');
select pg_temp.read(7);
select pg_temp.settle(7, 'take');
select pg_temp.sheet(2, 7, '10.70');
select pg_temp.settle(7, 'reopen');
select pg_temp.sheet(2, 7, '10.95');
select is(pg_temp.records(7), 'pr 10.85 results verified, sb 10.85 results verified',
  'the better result entered since, once corrected, gives the first one back');

-- Rights: only the functions above run these.
select ok(not has_function_privilege(r, 'private.marks_by_event(uuid, text)', 'execute'),
          r || ' cannot list the marks of an athlete')
from unnest(array['anon', 'authenticated']) r;
select ok(not has_function_privilege(r, 'private.draw_results_since(uuid, text, text, text, jsonb)', 'execute'),
          r || ' cannot draw a record from the results')
from unnest(array['anon', 'authenticated']) r;

select * from finish();
rollback;
