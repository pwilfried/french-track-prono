-- pgTAP: an account deleted at the very moment the admin saves the points (#2970), with two real
-- connections (dblink): the points of the others are saved, for an event and for the Manager.
-- The two connections commit: the test deletes what it created.
-- Run with `supabase test db`.
begin;
create extension if not exists dblink with schema extensions;
select plan(5);

-- What this test commits, removed before (a run cut short) and after.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    alter table admin_actions disable trigger append_only;
    delete from admin_actions where admin_id = 'e2970000-0000-0000-0000-000000000001';
    alter table admin_actions enable trigger append_only;
    delete from manager_leagues where name = 'Course2970';
    delete from competitions where slug = 'course2970';
    delete from profiles where pseudo like 'Course2970 %';
    delete from auth.users where email like 'course2970-%@example.test';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

-- 1 is the admin; 2 stays; 3 and 4 delete their account. All four already have points.
select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  select ('e2970000-0000-0000-0000-00000000000' || n)::uuid, 'course2970-' || n || '@example.test'
  from generate_series(1, 4) n;
  insert into auth.sessions (id, user_id)
  select id, id from auth.users where email like 'course2970-%@example.test';
  insert into profiles (id, pseudo, age_confirmed_at, is_admin)
  select ('e2970000-0000-0000-0000-00000000000' || n)::uuid, 'Course2970 ' || n, now(), n = 1
  from generate_series(1, 4) n;
  insert into competitions (id, slug, name, starts_on, ends_on)
  values ('c2970000-0000-0000-0000-000000000001', 'course2970', 'Meeting Course2970',
          current_date - 1, current_date);
  insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
  values ('e2970000-0000-0000-0001-000000000001', 'c2970000-0000-0000-0000-000000000001',
          'course2970-100m', '100 m', 'M', now() - interval '1 day', now() - interval '1 day');
  insert into score_events (user_id, competition_id, event_id, source, points, reason)
  select id, 'c2970000-0000-0000-0000-000000000001', 'e2970000-0000-0000-0001-000000000001',
         'prediction', 1, 'prediction'
  from profiles where pseudo like 'Course2970 %';
  insert into manager_leagues (id, name, owner_id, rules)
  values ('12970000-0000-0000-0000-000000000001', 'Course2970',
          'e2970000-0000-0000-0000-000000000001', public_manager_rules());
  insert into manager_members (league_id, user_id)
  select '12970000-0000-0000-0000-000000000001', id from profiles where pseudo like 'Course2970 %';
  insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                              complete)
  select '12970000-0000-0000-0000-000000000001', 'c2970000-0000-0000-0000-000000000001', id,
         true, 1, 1, 0, false
  from profiles where pseudo like 'Course2970 %';
$sql$);

-- `b` is the admin, through the API. A wait that never ends fails the test.
select dblink_exec(c, $sql$ set statement_timeout = '20s' $sql$) from unnest(array['a', 'b']) c;
select dblink_exec('b', $sql$
  set role authenticated;
  set request.jwt.claims = '{"sub":"e2970000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}';
$sql$);
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

-- `a` begins to delete the account (its first locks, in the order of the deletion), `b` saves the points, which waits for `a`;
-- then `a` ends the deletion and commits. Returns whether `b` waited, and the error code of each
-- (« ok »: none).
create function pg_temp.race(p_player int, p_first_step text, p_save text)
returns text language plpgsql as $$
declare
  v_player uuid := ('e2970000-0000-0000-0000-00000000000' || p_player)::uuid;
  v_waited boolean := false;
  v_deletion text := 'ok';
  v_save text := 'ok';
begin
  perform dblink_exec('a', format('set request.jwt.claims = %L', json_build_object(
    'sub', v_player, 'session_id', v_player, 'role', 'authenticated', 'aal', 'aal2')));
  perform dblink_exec('a', 'begin');
  perform * from dblink('a', format(p_first_step, v_player)) t(x text);
  perform dblink_send_query('b', p_save);
  for i in 1..400 loop
    v_waited := (select p.pid from pids p where c = 'a')
                = any (pg_blocking_pids((select p.pid from pids p where c = 'b')));
    exit when v_waited or dblink_is_busy('b') = 0;
    perform pg_sleep(0.025);
  end loop;
  begin
    perform * from dblink('a', 'select delete_my_account()') t(x text);
  exception when others then
    v_deletion := sqlstate;
  end;
  perform dblink_exec('a', 'commit');
  begin
    perform * from dblink_get_result('b') t(x text);
  exception when others then
    v_save := sqlstate;
  end;
  perform * from dblink_get_result('b') t(x text);
  return format('%s, deletion %s, points %s',
                case when v_waited then 'waited' else 'did not wait' end, v_deletion, v_save);
end $$;

select is(pg_temp.race(3, 'select id from profiles where id = %L for update',
  $$select set_event_scores('e2970000-0000-0000-0001-000000000001', (
      select jsonb_agg(jsonb_build_object(
        'user_id', 'e2970000-0000-0000-0000-00000000000' || n, 'points', 10 + n))
      from generate_series(2, 4) n))$$),
  'waited, deletion ok, points ok',
  'the points of an event wait for a deletion under way, and both end well');
select is((select array_agg(format('%s %s', p.pseudo, s.points) order by p.pseudo)
           from score_events s left join profiles p on p.id = s.user_id
           where s.event_id = 'e2970000-0000-0000-0001-000000000001'),
  array['Course2970 2 12', 'Course2970 4 14'], 'the others have their new points');

select is(pg_temp.race(4, 'select private.hand_manager_leagues_over(%L)',
  $$select admin_set_manager_scores('c2970000-0000-0000-0000-000000000001', (
      select jsonb_agg(jsonb_build_object(
        'league_id', '12970000-0000-0000-0000-000000000001',
        'user_id', 'e2970000-0000-0000-0000-00000000000' || n, 'lined_up', true,
        'total', 10 + n, 'hungarian', 10 + n, 'bonus', 0))
      from unnest(array[1, 2, 4]) n))$$),
  'waited, deletion ok, points ok',
  'the Manager scores wait for a deletion under way, and both end well');
select is((select array_agg(format('%s %s', p.pseudo, s.total) order by p.pseudo)
           from manager_scores s left join profiles p on p.id = s.user_id
           where s.league_id = '12970000-0000-0000-0000-000000000001'),
  array['Course2970 1 11', 'Course2970 2 12'], 'the other participants have their new scores');

select pg_temp.clean();
select ok(not exists (select 1 from profiles where pseudo like 'Course2970 %')
          and not exists (select 1 from auth.users where email like 'course2970-%@example.test')
          and not exists (select 1 from competitions where slug = 'course2970')
          and not exists (select 1 from manager_leagues where name = 'Course2970')
          and not exists (select 1 from admin_actions
                          where admin_id = 'e2970000-0000-0000-0000-000000000001'),
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
