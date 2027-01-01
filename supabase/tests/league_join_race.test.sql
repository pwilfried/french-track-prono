-- pgTAP: players who enter a prediction league at the very same moment (#2967), with two real
-- connections (dblink): the last place is taken once, by code, in one tap or by a member coming
-- back. The two connections commit: the test deletes what it created.
-- Run with `supabase test db`.
begin;
create extension if not exists dblink with schema extensions;
select plan(12);

-- What this test commits, removed before (a run cut short) and after.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    delete from leagues where name like 'Course2967 %';
    delete from competitions where slug = 'course2967';
    delete from profiles where pseudo like 'Course2967 %';
    delete from auth.users where email like 'course2967-%@example.test';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

-- 52 players: 1 to 49 fill the private leagues up to one place; 50 left one of them; 51 and 52 are
-- the newcomers. The public league is far from its 200 places.
select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  select ('e2967000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'course2967-' || n || '@example.test'
  from generate_series(1, 52) n;
  insert into profiles (id, pseudo, age_confirmed_at)
  select ('e2967000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Course2967 ' || n, now()
  from generate_series(1, 52) n;
  insert into competitions (slug, name, starts_on, ends_on)
  values ('course2967', 'Meeting Course2967', current_date + 5, current_date + 6);
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
  select id, 'course2967-100m', '100 m', 'M', now() + interval '5 days', now() + interval '5 days'
  from competitions where slug = 'course2967';
  insert into leagues (name, owner_id, is_public)
  select 'Course2967 ' || s, 'e2967000-0000-0000-0000-000000000001', s = 'public'
  from unnest(array['code', 'back', 'public']) s;
  insert into league_competitions (league_id, competition_id)
  select l.id, c.id from leagues l, competitions c
  where l.name like 'Course2967 %' and c.slug = 'course2967';
  insert into league_memberships (league_id, user_id, role)
  select l.id, ('e2967000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
         (case when n = 1 then 'owner' else 'member' end)::league_role
  from leagues l, generate_series(1, 49) n
  where l.name like 'Course2967 %' and (n = 1 or not l.is_public);
  insert into league_memberships (league_id, user_id, left_at)
  select id, 'e2967000-0000-0000-0000-000000000050', now() from leagues where name = 'Course2967 back';
$sql$);

-- Both act as players, as through the API. A wait that never ends fails the test.
select dblink_exec(c, $sql$
  set statement_timeout = '20s';
  set role authenticated;
$sql$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

create function pg_temp.act_as(p_conn text, p_player int) returns void language sql as $$
  select dblink_exec(p_conn, format('set request.jwt.claims = %L', json_build_object(
    'sub', 'e2967000-0000-0000-0000-' || lpad(p_player::text, 12, '0'),
    'role', 'authenticated', 'aal', 'aal2')))
$$;

-- `a` enters first and keeps its transaction open; `b` enters too, which ends or waits for `a`;
-- then `a` commits. Returns whether `b` waited, and its error code (« ok »: none).
create function pg_temp.race(p_player_a int, p_first text, p_player_b int, p_second text)
returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text := 'ok';
begin
  perform pg_temp.act_as('a', p_player_a);
  perform pg_temp.act_as('b', p_player_b);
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

create function pg_temp.by_code(p_league text) returns text language sql as $$
  select format('select join_league(%L)', invite_code) from leagues where name = 'Course2967 ' || p_league
$$;
create function pg_temp.one_tap(p_league text) returns text language sql as $$
  select format('select join_public_league(%L)', id) from leagues where name = 'Course2967 ' || p_league
$$;
create function pg_temp.come_back(p_league text) returns text language sql as $$
  select format('select rejoin_league(%L)', id) from leagues where name = 'Course2967 ' || p_league
$$;
create function pg_temp.members(p_league text) returns bigint language sql as $$
  select count(*) from league_members m join leagues l on l.id = m.league_id
  where l.name = 'Course2967 ' || p_league
$$;
create function pg_temp.is_in(p_league text, p_player int) returns boolean language sql as $$
  select exists (select 1 from league_members m join leagues l on l.id = m.league_id
    where l.name = 'Course2967 ' || p_league
      and m.user_id = ('e2967000-0000-0000-0000-' || lpad(p_player::text, 12, '0'))::uuid)
$$;

select is(pg_temp.members('code'), 49::bigint, 'the private league has one place left');
select is(pg_temp.race(51, pg_temp.by_code('code'), 52, pg_temp.by_code('code')),
  'waited, 54000', 'of two players who enter at once, the second waits, then finds the league full');
select is(pg_temp.members('code'), 50::bigint, 'the league holds 50 members, no more');
select ok(pg_temp.is_in('code', 51) and not pg_temp.is_in('code', 52), 'the first one has the place');

select is(pg_temp.members('back'), 49::bigint, 'the league a member left has one place left');
select is(pg_temp.race(51, pg_temp.by_code('back'), 50, pg_temp.come_back('back')),
  'waited, 54000', 'a member coming back does not get past the limit either');
select is(pg_temp.members('back'), 50::bigint, 'that league holds 50 members, no more');
select ok(not pg_temp.is_in('back', 50), 'the member who left is still out');

select is(pg_temp.race(51, pg_temp.one_tap('public'), 51, pg_temp.one_tap('public')),
  'waited, ok', 'a player who enters a public league from two tabs gets no error');
select is(pg_temp.members('public'), 2::bigint, 'and is a member once');
select is(pg_temp.race(52, pg_temp.one_tap('public'), 50, pg_temp.one_tap('public')),
  'waited, ok', 'with places left, two players who enter at once both get in');

select dblink_exec('a', 'reset role');
select pg_temp.clean();
select ok(not exists (select 1 from leagues where name like 'Course2967 %')
          and not exists (select 1 from profiles where pseudo like 'Course2967 %')
          and not exists (select 1 from auth.users where email like 'course2967-%@example.test')
          and not exists (select 1 from competitions where slug = 'course2967'),
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
