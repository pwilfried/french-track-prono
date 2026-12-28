-- pgTAP: the attacks of the v0.73.3 break check that the database pushes back (#2787). The fix under
-- attack: a mark waiting under one of our results goes with the page it was read on (#2786). Its own
-- test plays the three gestures of the admin; here, the ways around them. What an unlinking does to
-- the records it had replaced is in unlinked_page_gives_records_back.test.sql (#2798).
-- Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('27870000-0000-0000-0000-000000000001', 'unlink-attacks@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('27870000-0000-0000-0000-000000000001', 'Admin Attaque', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"27870000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

create function pg_temp.athlete(n int) returns uuid language sql as
$$ select ('27870000-aaaa-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('27870000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does, with this athlete alone on it.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), jsonb_build_array(jsonb_build_object(
     'athlete_id', pg_temp.athlete(p_athlete), 'place', 1, 'mark', p_mark))) $$;
-- The PB and the SB read on a World Athletics page (the athlete's first one by default). True when
-- one is written.
create function pg_temp.read_wa(p_athlete int, p_mark text, p_page text default null,
                                p_surface text default 'outdoor')
returns boolean language sql as
$$ select bool_or(admin_wa_save_record(pg_temp.athlete(p_athlete),
     coalesce(p_page, (27870000 + p_athlete)::text), '100 m', kind, p_surface, p_mark,
     p_mark::numeric, '2027-05-20', 'Meeting Lu')) from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.read_wikidata(p_athlete int, p_mark text) returns boolean language sql as
$$ select admin_wikidata_save_record(pg_temp.athlete(p_athlete), 'Q' || 27870000 + p_athlete,
     '100 m', p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu') $$;
-- The PB and the SB typed by the admin.
create function pg_temp.type_records(p_athlete int, p_mark text) returns void language sql as
$$ select admin_set_athlete_record(pg_temp.athlete(p_athlete), '100 m', kind, p_mark,
     p_mark::numeric, '2027-05-01') from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.marks(n int, p_surface text default 'outdoor') returns text language sql as
$$ select string_agg(concat_ws(' ', kind, mark, source, case when verified then 'verified' end),
                     ', ' order by kind)
   from athlete_records where athlete_id = pg_temp.athlete(n) and surface = p_surface $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id,
                      world_athletics_status, wikidata_id, wikidata_status)
select pg_temp.athlete(n), 'unlink-attack-' || n, 'Fictive ' || n, 'FRA', 'F',
       (27870000 + n)::text, 'linked', 'Q' || 27870000 + n, 'linked'
from generate_series(1, 13) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue) values
  ('27870000-cccc-0000-0000-000000000001', 'unlink-attacks', 'Meeting Attaque', '2027-06-01',
   '2027-06-02', 'outdoor'),
  ('27870000-cccc-0000-0000-000000000002', 'unlink-attacks-hall', 'Meeting Salle', '2027-02-01',
   '2027-02-01', 'indoor');
-- Events 1 and 2 outdoors, 3 indoors.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), ('27870000-cccc-0000-0000-00000000000' || c)::uuid, 'unlink-attacks-' || n,
       '100 m', 'F', at, at
from (values (1, 1, timestamptz '2027-06-01 18:00Z'), (2, 1, '2027-06-02 18:00Z'),
             (3, 2, '2027-02-01 18:00Z')) e(n, c, at);
-- The 13th, a duplicate, is entered nowhere.
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 3) e, generate_series(1, 12) a;

-- 1: a reading of the first page still under way when the admin links another one.
select pg_temp.sheet(1, 1, '10.12');
select pg_temp.read_wa(1, '10.80');
select admin_link_athlete_world_athletics(pg_temp.athlete(1), '27879999');
select ok(not pg_temp.read_wa(1, '10.80'), 'the page unlinked gives nothing any more');
select pg_temp.read_wa(1, '10.85', '27879999');
select pg_temp.sheet(1, 1, '10.92');
select is(pg_temp.marks(1), 'pr 10.85 world_athletics, sb 10.85 world_athletics',
  'the correction gives the marks of the new page, not those of the first one');

-- 2: the same page linked again is no change: its marks still wait.
select pg_temp.sheet(1, 2, '10.12');
select pg_temp.read_wa(2, '10.80');
select admin_link_athlete_world_athletics(pg_temp.athlete(2), '27870002');
select pg_temp.sheet(1, 2, '10.92');
select is(pg_temp.marks(2), 'pr 10.80 world_athletics, sb 10.80 world_athletics',
  'linking the same page again forgets nothing');

-- 3: the mistake first, the correction before the unlinking: the marks come out, then go.
select pg_temp.sheet(1, 3, '10.12');
select pg_temp.read_wa(3, '10.80');
select pg_temp.sheet(1, 3, '10.92');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(3));
select is((select count(*)::int from athlete_records
           where athlete_id = pg_temp.athlete(3) and source = 'world_athletics'), 0,
  'unlinked after the correction, the page leaves no record');

-- 4 to 6: records typed by the admin, under a mistake, with the page then the item taken away.
select pg_temp.type_records(4, '10.90');
select pg_temp.sheet(1, 4, '10.12');
select pg_temp.read_wa(4, '10.80');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(4));
select pg_temp.sheet(1, 4, '10.95');
select is(pg_temp.marks(4), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'typed records come back after a World Athletics page is unlinked');
select pg_temp.type_records(5, '10.90');
select pg_temp.sheet(1, 5, '10.12');
select pg_temp.read_wikidata(5, '10.80');
select admin_mark_athlete_absent_from_wikidata(pg_temp.athlete(5));
select pg_temp.sheet(1, 5, '10.95');
select is(pg_temp.marks(5), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'typed records come back after a Wikidata item is taken away');
select pg_temp.sheet(1, 6, '10.12');
select pg_temp.read_wa(6, '10.80');
select pg_temp.type_records(6, '10.90');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(6));
select pg_temp.sheet(1, 6, '10.95');
select is(pg_temp.marks(6), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'records typed over the mistake stay, the mark that waited does not come out');

-- 7: two of our results, the wrong one on top of the true one.
select pg_temp.sheet(1, 7, '10.70');
select pg_temp.sheet(2, 7, '10.12');
select pg_temp.read_wa(7, '10.80');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(7));
select is(pg_temp.marks(7), 'pr 10.12 results, sb 10.12 results', 'our results hold the records');
select pg_temp.sheet(2, 7, '10.92');
select is(pg_temp.marks(7), 'pr 10.70 results, sb 10.70 results',
  'the correction gives the records of our other result');

-- 8: the link taken away twice, with a sheet sent again in between.
select pg_temp.sheet(1, 8, '10.12');
select pg_temp.read_wa(8, '10.80');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(8));
select pg_temp.sheet(1, 8, '10.12');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(8));
select pg_temp.sheet(1, 8, '10.92');
select is(pg_temp.marks(8), 'pr 10.92 results, sb 10.92 results', 'unlinking twice changes nothing');

-- 9: indoors.
select pg_temp.sheet(3, 9, '10.12');
select pg_temp.read_wa(9, '10.80', null, 'indoor');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(9));
select pg_temp.sheet(3, 9, '10.92');
select is(pg_temp.marks(9, 'indoor'), 'pr 10.92 results, sb 10.92 results',
  'an indoor mark is forgotten too');

-- 10: unlinking World Athletics leaves the Wikidata mark, whose item is still linked.
select pg_temp.read_wikidata(10, '10.80');
select pg_temp.sheet(1, 10, '10.12');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(10));
select pg_temp.sheet(1, 10, '10.92');
select is(pg_temp.marks(10), 'pr 10.80 wikidata, sb 10.92 results',
  'unlinking World Athletics keeps the waiting mark of Wikidata');

-- 11: the item linked by the « safe links » batch, then the batch undone.
update athletes set wikidata_id = null, wikidata_status = 'to_review' where id = pg_temp.athlete(11);
insert into athlete_wikidata_candidates (athlete_id, wikidata_id, label, country_code)
values (pg_temp.athlete(11), 'Q27870011', 'Fictive 11', 'FRA');
create temp table batch as select * from admin_link_safe_wikidata(jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.athlete(11), 'wikidata_id', 'Q27870011')));
select pg_temp.read_wikidata(11, '10.80');
select pg_temp.sheet(1, 11, '10.12');
select is((select admin_undo_safe_wikidata_links(batch) from batch), 1, 'the batch is undone');
select pg_temp.sheet(1, 11, '10.92');
select is(pg_temp.marks(11), 'pr 10.92 results, sb 10.92 results',
  'undoing a batch of links forgets the waiting marks too');

-- 12: the waiting mark of a duplicate does not follow it into the athlete kept.
select pg_temp.sheet(1, 12, '10.12');
select pg_temp.read_wa(12, '10.80');
update athletes set world_athletics_id = null, world_athletics_status = 'unknown'
where id = pg_temp.athlete(13);
select admin_merge_athlete(pg_temp.athlete(12), pg_temp.athlete(13));
select is((select world_athletics_id from athletes where id = pg_temp.athlete(13)), '27870012',
  'the page follows the duplicate');
select admin_unlink_athlete_world_athletics(pg_temp.athlete(13));
select pg_temp.sheet(1, 13, '10.92');
select is((select count(*)::int from athlete_records
           where athlete_id = pg_temp.athlete(13)
             and (mark = '10.80' or source = 'world_athletics')), 0,
  'unlinked after the merge, its marks do not come out');

-- Whatever the path, nothing read on a page or an item gone waits under a result.
select is((select count(*)::int from athlete_records r join athletes a on a.id = r.athlete_id
           where a.slug like 'unlink-attack-%'
             and ((r.before_results #>> '{record,source}' = 'world_athletics'
                   and a.world_athletics_id is null)
               or (r.before_results #>> '{record,source}' = 'wikidata' and a.wikidata_id is null))), 0,
  'no mark waits for an athlete without its link');

select * from finish();
rollback;
