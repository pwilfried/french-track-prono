-- pgTAP: a page or an item read at the very moment the admin unlinks it (#2799), with two real
-- connections (dblink, as national_team_publish_race). Whichever comes first, nothing of the page
-- stays on the athlete. Eight athletes, one race per athlete; each has run 10.12 on 100 m in our
-- results. The two connections commit: the test deletes what it created.
begin;
create extension if not exists dblink with schema extensions;
select plan(17);

create function pg_temp.athlete(n int) returns uuid language sql immutable as $$
  select ('27990000-aaaa-0000-0000-00000000000' || n)::uuid
$$;

-- What this test commits, removed before (a run cut short) and after. The admin log refuses it: its
-- append-only guard is off for this one transaction.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    alter table admin_actions disable trigger append_only;
    delete from admin_actions where admin_id = '27990000-0000-0000-0000-000000000001';
    alter table admin_actions enable trigger append_only;
    delete from competitions where slug = 'course2799';
    delete from athletes where slug like 'course2799-%';
    delete from auth.users where id = '27990000-0000-0000-0000-000000000001';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  values ('27990000-0000-0000-0000-000000000001', 'course2799@example.test');
  insert into profiles (id, pseudo, age_confirmed_at, is_admin)
  values ('27990000-0000-0000-0000-000000000001', 'Course2799', now(), true);
  insert into athletes (id, slug, name, country_code, gender, world_athletics_id,
                        world_athletics_status, wikidata_id, wikidata_status)
  select ('27990000-aaaa-0000-0000-00000000000' || n)::uuid, 'course2799-' || n, 'Course2799 ' || n,
         'FRA', 'F', (27990000 + n)::text, 'linked', 'Q' || 27990000 + n, 'linked'
  from generate_series(1, 8) n;
  insert into competitions (id, slug, name, starts_on, ends_on, venue)
  values ('27990000-cccc-0000-0000-000000000001', 'course2799', 'Course 2799', '2027-06-01',
          '2027-06-02', 'outdoor');
  insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
  values ('27990000-eeee-0000-0000-000000000001', '27990000-cccc-0000-0000-000000000001',
          'course2799-100', '100 m', 'F', '2027-06-01 18:00Z', '2027-06-01 18:00Z');
  insert into entries (event_id, athlete_id)
  select '27990000-eeee-0000-0000-000000000001', id from athletes where slug like 'course2799-%';
  insert into results (event_id, athlete_id, rank, mark)
  select '27990000-eeee-0000-0000-000000000001', id, 1, '10.12'
  from athletes where slug like 'course2799-%';
$sql$);

-- The import runs as the server, the admin through the API; the role of the server may call both,
-- and the claims name the admin for the log. A wait that never ends fails the test.
select dblink_exec(c, $sql$
  set statement_timeout = '20s';
  set request.jwt.claims = '{"sub": "27990000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}';
  set role service_role;
$sql$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

-- `a` runs the first action and keeps its transaction open; `b` sends the second one, which ends or
-- waits for `a`; then `a` commits. Returns whether `b` waited, and what it answered (t, f, nothing)
-- or its error code.
create function pg_temp.race(p_first text, p_second text) returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text;
begin
  perform dblink_exec('a', 'begin');
  perform * from dblink('a', p_first) t(x text);
  perform dblink_send_query('b', p_second);
  for i in 1..400 loop
    v_waited := (select p.pid from pids p where c = 'a')
                = any (pg_blocking_pids((select p.pid from pids p where c = 'b')));
    exit when v_waited or dblink_is_busy('b') = 0;
    perform pg_sleep(0.025);
  end loop;
  perform dblink_exec('a', 'commit');
  begin
    select x into v_outcome from dblink_get_result('b') t(x text);
  exception when others then
    v_outcome := sqlstate;
  end;
  perform * from dblink_get_result('b') t(x text);
  return case when v_waited then 'waited, ' else 'did not wait, ' end
    || coalesce(nullif(v_outcome, ''), 'done');
end $$;

create function pg_temp.read_wa(n int, p_discipline text, p_mark text) returns text language sql as $$
  select format('select admin_wa_save_record(%L, %L, %L, ''pr'', ''outdoor'', %L, %L, ''2027-05-20'', ''Meeting Lu'')',
                pg_temp.athlete(n), 27990000 + n, p_discipline, p_mark, p_mark)
$$;
create function pg_temp.read_wikidata(n int, p_discipline text, p_mark text) returns text
language sql as $$
  select format('select admin_wikidata_save_record(%L, %L, %L, %L, %L, ''2027-05-20'', ''Meeting Lu'')',
                pg_temp.athlete(n), 'Q' || 27990000 + n, p_discipline, p_mark, p_mark)
$$;
create function pg_temp.unlink_wa(n int) returns text language sql as $$
  select format('select admin_unlink_athlete_world_athletics(%L)', pg_temp.athlete(n))
$$;
create function pg_temp.unlink_wikidata(n int) returns text language sql as $$
  select format('select admin_unlink_athlete_wikidata(%L)', pg_temp.athlete(n))
$$;
-- The PBs of the athlete, each with the mark that waits under it.
create function pg_temp.pbs(n int) returns text language sql as $$
  select string_agg(concat_ws(' ', discipline, mark, source,
                              'over ' || (before_results #>> '{record,mark}')), ', ' order by discipline)
  from athlete_records where athlete_id = pg_temp.athlete(n) and kind = 'pr'
$$;

select is(pg_temp.pbs(1), '100 m 10.12 results', 'our result holds the PB before the races');

-- The link taken away first: the reading waits, then finds no link.
select is(pg_temp.race(pg_temp.unlink_wa(1), pg_temp.read_wa(1, '100 m', '10.80')), 'waited, f',
  'a page read during its removal waits for it, then writes nothing');
select is(pg_temp.pbs(1), '100 m 10.12 results', '…no mark waits under our result');
select is(pg_temp.race(pg_temp.unlink_wa(2), pg_temp.read_wa(2, '200 m', '20.80')), 'waited, f',
  'so it does for a discipline without a record');
select is(pg_temp.pbs(2), '100 m 10.12 results', '…no record of the page is written');
select is(pg_temp.race(pg_temp.unlink_wikidata(3), pg_temp.read_wikidata(3, '200 m', '20.80')),
  'waited, f', 'an item read during its removal waits for it, then writes nothing');
select is(pg_temp.pbs(3), '100 m 10.12 results', '…no record of the item is written');

-- The reading first: the removal waits, then forgets what was read.
select is(pg_temp.race(pg_temp.read_wa(4, '100 m', '10.80'), pg_temp.unlink_wa(4)), 'waited, done',
  'the removal of a page waits for the mark being read');
select is(pg_temp.pbs(4), '100 m 10.12 results', '…and forgets the mark that waited');
select is(pg_temp.race(pg_temp.read_wa(5, '100 m', '10.05'), pg_temp.unlink_wa(5)), 'waited, done',
  'so it does for a mark better than our result');
select is(pg_temp.pbs(5), '100 m 10.12 results', '…and our result comes back');
select is(pg_temp.race(pg_temp.read_wikidata(6, '100 m', '10.05'), pg_temp.unlink_wikidata(6)),
  'waited, done', 'the removal of an item waits for the mark being read');
select is(pg_temp.pbs(6), '100 m 10.12 results', '…and our result comes back');

-- Only the link is held: two readings of an athlete do not wait for each other.
select is(pg_temp.race(pg_temp.read_wa(7, '200 m', '20.80'),
                       pg_temp.read_wikidata(7, '400 m', '50.10')), 'did not wait, t',
  'the page and the item of an athlete are read at the same time');
select is(pg_temp.pbs(7), '100 m 10.12 results, 200 m 20.80 world_athletics, 400 m 50.10 wikidata',
  '…and both marks are written');
-- The page taken away while the item is read: the item keeps its link and its mark.
select is(pg_temp.race(pg_temp.unlink_wa(8), pg_temp.read_wikidata(8, '200 m', '20.80')),
  'waited, t', 'an item read while the page goes waits, then is written');

select dblink_exec('a', 'reset role');
select pg_temp.clean();
select is((select count(*) from competitions where slug = 'course2799')
          + (select count(*) from athletes where slug like 'course2799-%')
          + (select count(*) from auth.users where email = 'course2799@example.test'), 0::bigint,
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
