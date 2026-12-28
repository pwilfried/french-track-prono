-- pgTAP: the records of a duplicate keep, once merged, the result they come from and what they had
-- replaced: correcting the result still corrects them (#2800). A verified record wins the merge, and
-- still wins once a result above it is corrected. Rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('28000000-0000-0000-0000-000000000001', 'merged-records@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('28000000-0000-0000-0000-000000000001', 'Admin Fusion', now(), true);
select set_config('request.jwt.claims',
  '{"sub":"28000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- Each case has its pair: the duplicate, entered in event 1, and the athlete kept, in event 2.
create function pg_temp.dup(n int) returns uuid language sql as
$$ select ('28000000-aaaa-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.kept(n int) returns uuid language sql as
$$ select ('28000000-bbbb-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.event(n int) returns uuid language sql as
$$ select ('28000000-eeee-0000-0000-00000000000' || n)::uuid $$;
-- The sheet of an event, sent as the back-office does, with this athlete alone on it: each case is
-- played to the end before the next.
create function pg_temp.sheet(p_event int, p_athlete uuid, p_mark text) returns void language sql as
$$ select admin_set_performances(pg_temp.event(p_event), jsonb_build_array(jsonb_build_object(
     'athlete_id', p_athlete, 'place', 1, 'mark', p_mark))) $$;
-- The PB and the SB read on the World Athletics page of the duplicate, or typed by the admin.
create function pg_temp.read_wa(n int, p_mark text) returns void language sql as
$$ select admin_wa_save_record(pg_temp.dup(n), (28000000 + n)::text, '100 m', kind, 'outdoor',
     p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu') from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.type_records(p_athlete uuid, p_mark text) returns void language sql as
$$ select admin_set_athlete_record(p_athlete, '100 m', kind, p_mark, p_mark::numeric, '2027-05-01')
   from unnest(array['pr', 'sb']) kind $$;
create function pg_temp.merge(n int) returns void language sql as
$$ select admin_merge_athlete(pg_temp.dup(n), pg_temp.kept(n)) $$;
create function pg_temp.marks(n int) returns text language sql as
$$ select string_agg(concat_ws(' ', kind, mark, source, case when verified then 'verified' end),
                     ', ' order by kind)
   from athlete_records where athlete_id = pg_temp.kept(n) $$;

insert into athletes (id, slug, name, country_code, gender, world_athletics_id,
                      world_athletics_status)
select pg_temp.dup(n), 'merged-dup-' || n, 'Doublon ' || n, 'FRA', 'F', (28000000 + n)::text,
       'linked'
from generate_series(1, 11) n;
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.kept(n), 'merged-kept-' || n, 'Fictive ' || n, 'FRA', 'F'
from generate_series(1, 11) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue) values
  ('28000000-cccc-0000-0000-000000000001', 'merged-records', 'Meeting Fusion', '2027-06-01',
   '2027-06-02', 'outdoor');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.event(n), '28000000-cccc-0000-0000-000000000001', 'merged-records-' || n, '100 m', 'F',
       at, at
from (values (1, timestamptz '2027-06-01 18:00Z'), (2, '2027-06-02 18:00Z')) e(n, at);
insert into entries (event_id, athlete_id)
select pg_temp.event(1), pg_temp.dup(n) from generate_series(1, 11) n
union all select pg_temp.event(2), pg_temp.kept(n) from generate_series(1, 11) n;

-- 1: the mistake of the issue.
select pg_temp.sheet(1, pg_temp.dup(1), '10.12');
select pg_temp.merge(1);
select is(pg_temp.marks(1), 'pr 10.12 results, sb 10.12 results', 'the records follow the duplicate');
select pg_temp.sheet(1, pg_temp.kept(1), '10.92');
select is(pg_temp.marks(1), 'pr 10.92 results, sb 10.92 results',
  'correcting the result after the merge corrects the records');

-- 2 and 3: a mark read waits under the mistake; its page goes with the athlete kept.
select pg_temp.sheet(1, pg_temp.dup(2), '10.12');
select pg_temp.read_wa(2, '10.80');
select pg_temp.merge(2);
select pg_temp.sheet(1, pg_temp.kept(2), '10.92');
select is(pg_temp.marks(2), 'pr 10.80 world_athletics, sb 10.80 world_athletics',
  'the mark that waited comes out while its page is linked');
select pg_temp.sheet(1, pg_temp.dup(3), '10.12');
select pg_temp.read_wa(3, '10.80');
select pg_temp.merge(3);
select admin_unlink_athlete_world_athletics(pg_temp.kept(3));
select pg_temp.sheet(1, pg_temp.kept(3), '10.92');
select is(pg_temp.marks(3), 'pr 10.92 results, sb 10.92 results',
  'it does not once its page is unlinked');

-- 4: the athlete kept has another page: the one of the duplicate goes at the merge.
update athletes set world_athletics_id = '28009999', world_athletics_status = 'linked'
where id = pg_temp.kept(4);
select pg_temp.sheet(1, pg_temp.dup(4), '10.12');
select pg_temp.read_wa(4, '10.80');
select pg_temp.merge(4);
select pg_temp.sheet(1, pg_temp.kept(4), '10.92');
select is(pg_temp.marks(4), 'pr 10.92 results, sb 10.92 results',
  'nor when the merge drops the page of the duplicate');

-- 5: a mark read holds the records of the duplicate, over our result; the athlete kept has a result
-- the admin had set aside by hand.
select pg_temp.sheet(2, pg_temp.kept(5), '10.70');
select pg_temp.type_records(pg_temp.kept(5), null);
select pg_temp.sheet(1, pg_temp.dup(5), '10.92');
select pg_temp.read_wa(5, '10.80');
select pg_temp.merge(5);
select is(pg_temp.marks(5), 'pr 10.80 world_athletics, sb 10.80 world_athletics',
  'the marks read follow the duplicate');
select admin_unlink_athlete_world_athletics(pg_temp.kept(5));
select is(pg_temp.marks(5), 'pr 10.92 results, sb 10.92 results',
  'unlinking the page after the merge gives the records of our result back');
select pg_temp.sheet(1, pg_temp.kept(5), '10.95');
select is(pg_temp.marks(5), 'pr 10.95 results, sb 10.95 results',
  'a result set aside by hand before the merge stays aside');

-- 6: records typed on the duplicate, under a mistake; the athlete kept has a better result.
select pg_temp.sheet(2, pg_temp.kept(6), '10.70');
select pg_temp.type_records(pg_temp.dup(6), '10.90');
select pg_temp.sheet(1, pg_temp.dup(6), '10.12');
select pg_temp.merge(6);
select is(pg_temp.marks(6), 'pr 10.12 results verified, sb 10.12 results verified',
  'the verified records of the duplicate win');
select pg_temp.sheet(1, pg_temp.kept(6), '10.95');
select is(pg_temp.marks(6), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'the correction gives the typed records back');

-- 7: the same, typed on the athlete kept.
select pg_temp.type_records(pg_temp.kept(7), '10.90');
select pg_temp.sheet(2, pg_temp.kept(7), '10.12');
select pg_temp.sheet(1, pg_temp.dup(7), '10.70');
select pg_temp.merge(7);
select is(pg_temp.marks(7), 'pr 10.12 results verified, sb 10.12 results verified',
  'the verified records of the athlete kept stay');
select pg_temp.sheet(2, pg_temp.kept(7), '10.95');
select is(pg_temp.marks(7), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'the correction gives the typed records back, not a result of the duplicate');

-- 8: nothing verified: the mistake of the athlete kept, corrected, lets the duplicate's result out.
select pg_temp.sheet(2, pg_temp.kept(8), '10.12');
select pg_temp.sheet(1, pg_temp.dup(8), '10.70');
select pg_temp.merge(8);
select is(pg_temp.marks(8), 'pr 10.12 results, sb 10.12 results', 'the records of the kept one stay');
select pg_temp.sheet(2, pg_temp.kept(8), '10.92');
select is(pg_temp.marks(8), 'pr 10.70 results, sb 10.70 results',
  'corrected, they give way to the better result of the duplicate');

-- 9: verified records typed on the duplicate replace a result, and forget where it came from.
select pg_temp.sheet(2, pg_temp.kept(9), '10.70');
select pg_temp.type_records(pg_temp.dup(9), '10.90');
select pg_temp.merge(9);
select is(pg_temp.marks(9), 'pr 10.90 admin verified, sb 10.90 admin verified',
  'typed records win over a result');
select is((select count(*)::int from athlete_records
           where athlete_id = pg_temp.kept(9) and result_event_id is not null), 0,
  'and no longer name its event');

-- 10: as 4, with a Wikidata item (it gives the PB only).
update athletes set wikidata_id = 'Q28000010', wikidata_status = 'linked' where id = pg_temp.dup(10);
update athletes set wikidata_id = 'Q28009999', wikidata_status = 'linked'
where id = pg_temp.kept(10);
select pg_temp.sheet(1, pg_temp.dup(10), '10.12');
select admin_wikidata_save_record(pg_temp.dup(10), 'Q28000010', '100 m', '10.05', 10.05,
  '2027-05-20', 'Meeting Lu');
select pg_temp.merge(10);
select pg_temp.sheet(1, pg_temp.kept(10), '10.92');
select is(pg_temp.marks(10), 'pr 10.92 results, sb 10.92 results',
  'the marks of an item the merge drops go too');

-- 11: a result of the duplicate set aside by hand, under a mistake of the athlete kept.
select pg_temp.sheet(1, pg_temp.dup(11), '10.70');
select pg_temp.type_records(pg_temp.dup(11), null);
select pg_temp.sheet(2, pg_temp.kept(11), '10.12');
select pg_temp.merge(11);
select pg_temp.sheet(2, pg_temp.kept(11), '10.92');
select is(pg_temp.marks(11), 'pr 10.92 results, sb 10.92 results',
  'a result of the duplicate set aside by hand stays aside too');

select ok(not has_function_privilege('anon', 'private.before_knowing(jsonb, jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'private.before_knowing(jsonb, jsonb)',
                                         'execute'),
  'before_knowing is not callable by players');

select * from finish();
rollback;
