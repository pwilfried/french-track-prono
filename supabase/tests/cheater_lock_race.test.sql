-- pgTAP: issue #2364 (v0.78 attack tests): a podium sent while the admin moves the time of the final,
-- with two real connections (dblink). The admin waits for the podium being written, and nothing
-- more goes in once the earlier lock is saved. The same two podiums sent from two tabs leave one.
-- The two connections commit: the test deletes what it created.
-- Run with `supabase test db`.
begin;
create extension if not exists dblink with schema extensions;
select plan(9);

-- What this test commits, removed before (a run cut short) and after. The admin log refuses it: its
-- append-only guard is off for this one transaction (as in restored_sabotage_race).
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    alter table admin_actions disable trigger append_only;
    delete from admin_actions where admin_id = 'c2364000-0000-0000-0000-000000000002';
    alter table admin_actions enable trigger append_only;
    delete from competitions where slug = 'course2364';
    delete from profiles where pseudo like 'Course2364 %';
    delete from auth.users where email like 'course2364-%@example.test';
    delete from athletes where slug like 'course2364-%';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

-- Player 1, admin 2, two finals in five days with the same four athletes.
select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  select ('c2364000-0000-0000-0000-00000000000' || n)::uuid, 'course2364-' || n || '@example.test'
  from generate_series(1, 2) n;
  insert into profiles (id, pseudo, age_confirmed_at, is_admin)
  select ('c2364000-0000-0000-0000-00000000000' || n)::uuid, 'Course2364 ' || n, now(), n = 2
  from generate_series(1, 2) n;
  insert into athletes (id, slug, name, country_code, gender)
  select ('c2364000-0000-0000-00aa-00000000000' || n)::uuid, 'course2364-' || n,
         'Demo Course ' || chr(64 + n), 'FRA', 'F' from generate_series(1, 4) n;
  insert into competitions (slug, name, starts_on, ends_on)
  values ('course2364', 'Meeting Course2364', current_date, current_date + 6);
  insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
  select ('c2364000-0000-0000-00ee-00000000000' || n)::uuid, id, 'course2364-' || n, '100 m', 'F',
         now() + interval '5 days', now() + interval '5 days'
  from competitions, generate_series(1, 2) n where slug = 'course2364';
  insert into entries (event_id, athlete_id)
  select e.id, a.id from events e, athletes a
  where e.slug like 'course2364-%' and a.slug like 'course2364-%';
$sql$);

-- Both act through the API. A wait that never ends fails the test.
select dblink_exec(c, $sql$
  set statement_timeout = '20s';
  set role authenticated;
$sql$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

create function pg_temp.act_as(p_conn text, p_user int) returns void language sql as $$
  select dblink_exec(p_conn, format('set request.jwt.claims = %L', json_build_object(
    'sub', 'c2364000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated', 'aal', 'aal2')))
$$;
-- The podium as the app sends it: written, or replaced. `p_first`: the athlete put first.
create function pg_temp.podium(p_event int, p_first int) returns text language sql as $$
  select format($q$insert into predictions (user_id, event_id, p1, p2, p3)
    values ('c2364000-0000-0000-0000-000000000001', 'c2364000-0000-0000-00ee-00000000000%s',
            'c2364000-0000-0000-00aa-00000000000%s', 'c2364000-0000-0000-00aa-000000000003',
            'c2364000-0000-0000-00aa-000000000004')
    on conflict (user_id, event_id) do update set p1 = excluded.p1 returning 'sent'$q$,
    p_event, p_first)
$$;
-- The admin notices that the final started a minute ago.
create function pg_temp.move(p_event int) returns text language sql as $$
  select format($q$select admin_update_event('course2364-%s', 'final', now() - interval '1 minute',
    now() - interval '1 minute')::text$q$, p_event)
$$;

-- `a` runs the first action and keeps its transaction open; `b` sends the second one, which ends or
-- waits for `a`; then `a` commits. Returns whether `b` waited, and its error code (« ok »: none).
create function pg_temp.race(p_user_a int, p_first text, p_user_b int, p_second text)
returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text := 'ok';
begin
  perform pg_temp.act_as('a', p_user_a);
  perform pg_temp.act_as('b', p_user_b);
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
    perform * from dblink_get_result('b') t(x text);
  exception when others then
    v_outcome := sqlstate;
  end;
  perform * from dblink_get_result('b') t(x text);
  return case when v_waited then 'waited, ' else 'did not wait, ' end || v_outcome;
end $$;
-- The athlete the player put first, by number; « none » without a podium.
create function pg_temp.first_of(p_event int) returns text language sql as $$
  select coalesce((select right(p1::text, 1) from predictions
    where event_id = ('c2364000-0000-0000-00ee-00000000000' || p_event)::uuid), 'none')
$$;
create function pg_temp.sent(p_event int, p_first int) returns text language plpgsql as $$
begin
  perform pg_temp.act_as('a', 1);
  perform * from dblink('a', pg_temp.podium(p_event, p_first)) t(x text);
  return 'ok';
exception when others then
  return sqlstate;
end $$;

select is(pg_temp.race(1, pg_temp.podium(1, 1), 1, pg_temp.podium(1, 2)), 'waited, ok',
  'two podiums sent at once from two tabs follow each other');
select is(pg_temp.first_of(1), '2', 'one podium is left, the last one sent');

select is(pg_temp.race(1, pg_temp.podium(2, 1), 2, pg_temp.move(2)), 'waited, ok',
  'the admin who moves the final waits for the podium being written');
select is(pg_temp.first_of(2), '1', 'this podium, sent before the move, is kept');
select is(pg_temp.sent(2, 2), 'P0001', 'the next one is refused: the final is locked');
select is(pg_temp.first_of(2), '1', 'and the podium does not move');

select pg_temp.act_as('b', 2);
select lives_ok(format('select * from dblink(''b'', %L) t(x text)', pg_temp.move(1)),
  'the admin moves the other final');
select is(pg_temp.sent(1, 1), 'P0001', 'a page left open since before the move sends nothing more');

select dblink_exec('a', 'reset role');
select pg_temp.clean();
select is((select count(*) from competitions where slug = 'course2364')
          + (select count(*) from auth.users where email like 'course2364-%')
          + (select count(*) from athletes where slug like 'course2364-%'), 0::bigint,
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
