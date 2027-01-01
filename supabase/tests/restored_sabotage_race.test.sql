-- pgTAP: a cancelled final restored at the very moment its player plays the card elsewhere (#2784),
-- with two real connections (dblink, as national_team_publish_race). Whichever comes first, a player
-- never has two sabotages. Players 1 to 5 of one league, 6 the admin, eight finals tomorrow. The two
-- connections commit: the test deletes what it created.
begin;
create extension if not exists dblink with schema extensions;
select plan(13);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2784000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;

-- What this test commits, removed before (a run cut short) and after. The admin log refuses it: its
-- append-only guard is off for this one transaction.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    alter table admin_actions disable trigger append_only;
    delete from admin_actions where admin_id = 'c2784000-0000-0000-0000-000000000006';
    alter table admin_actions enable trigger append_only;
    delete from leagues where id = 'c2784000-0000-0000-0004-000000000001';
    delete from competitions where slug = 'course2784';
    delete from athletes where slug like 'course2784-%';
    delete from auth.users where id::text like 'c2784000-0000-0000-0000-%';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

select dblink_exec('a', format($sql$
  insert into auth.users (id, email)
  select ('c2784000-0000-0000-0000-00000000000' || n)::uuid, 'course2784-' || n || '@example.test'
  from generate_series(1, 6) n;
  insert into profiles (id, pseudo, age_confirmed_at, is_admin)
  select ('c2784000-0000-0000-0000-00000000000' || n)::uuid, 'Course2784 ' || n, now(), n = 6
  from generate_series(1, 6) n;
  insert into competitions (id, slug, name, starts_on, ends_on)
  select %1$L, 'course2784', 'Course 2784', d, d + 2
  from (select (now() at time zone 'Europe/Paris')::date as d) today;
  insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
  select ('c2784000-0000-0000-0002-00000000000' || n)::uuid, %1$L, 'course2784-e' || n, '100 m', 'F',
         'final', now() + interval '1 day', now() + interval '1 day'
  from generate_series(1, 8) n;
  insert into athletes (id, slug, name, country_code, gender)
  select ('c2784000-0000-0000-0003-00000000000' || n)::uuid, 'course2784-' || n,
         'Course2784 Athlete ' || n, 'FRA', 'F'
  from generate_series(1, 3) n;
  insert into entries (event_id, athlete_id)
  select e.id, a.id from events e, athletes a
  where e.competition_id = %1$L and a.slug like 'course2784-%%';
  insert into leagues (id, name, owner_id, created_at)
  values (%2$L, 'Course 2784', 'c2784000-0000-0000-0000-000000000001', now() - interval '2 days');
  insert into league_members (league_id, user_id)
  select %2$L, ('c2784000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 5) n;
  update league_memberships set joined_at = now() - interval '2 days' where league_id = %2$L;
  insert into league_competitions (league_id, competition_id, added_at)
  values (%2$L, %1$L, now() - interval '2 days');
  insert into league_jokers (league_id, kind) values (%2$L, 'sabotage'), (%2$L, 'chrono')
  on conflict do nothing;
  insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
  select ('c2784000-0000-0000-0000-00000000000' || u)::uuid, e.id, %1$L,
         'c2784000-0000-0000-0003-000000000001', 'c2784000-0000-0000-0003-000000000002',
         'c2784000-0000-0000-0003-000000000003'
  from generate_series(1, 5) u, events e where e.competition_id = %1$L;
  insert into league_predictions (league_id, user_id, event_id)
  select %2$L, user_id, event_id from predictions where competition_id = %1$L
  on conflict do nothing;
$sql$, pg_temp.id('1', 1), pg_temp.id('4', 1)));

-- As through the API. A wait that never ends fails the test.
select dblink_exec(c, $sql$
  set statement_timeout = '20s';
  set role authenticated;
$sql$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

create function pg_temp.act_as(p_connection text, p_n int) returns void language sql as $$
  select dblink_exec(p_connection, format('set request.jwt.claims = %L',
    json_build_object('sub', pg_temp.id('0', p_n), 'role', 'authenticated', 'aal', 'aal2')))
$$;
-- Player 6 is the admin; the target is always player 5.
create function pg_temp.play(p_event int) returns text language sql as $$
  select format('select play_league_joker(%L, %L, ''sabotage'', %L)',
                pg_temp.id('4', 1), pg_temp.id('2', p_event), pg_temp.id('0', 5))
$$;
create function pg_temp.cancel(p_event int) returns text language sql as $$
  select format('select admin_cancel_event(%L, ''weather'')', 'course2784-e' || p_event)
$$;
create function pg_temp.restore(p_event int) returns text language sql as $$
  select format('select admin_restore_event(%L)', 'course2784-e' || p_event)
$$;
create function pg_temp.run(p_user int, p_query text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('a', p_user);
  perform * from dblink('a', p_query) t(x text);
end $$;

-- `a` runs the first action and keeps its transaction open; `b` sends the second one, which ends or
-- waits for `a`; then `a` commits. Returns whether `b` waited, and its error code (« ok »: none).
create function pg_temp.race(p_first_user int, p_first text, p_second_user int, p_second text)
returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text := 'ok';
begin
  perform pg_temp.act_as('a', p_first_user);
  perform pg_temp.act_as('b', p_second_user);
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

-- The finals where a card of a player is down.
create function pg_temp.down(p_n int) returns text language sql as $$
  select coalesce(string_agg(right(event_id::text, 1), ',' order by event_id), 'none')
  from league_joker_plays
  where league_id = pg_temp.id('4', 1) and user_id = pg_temp.id('0', p_n)
    and not private.joker_given_back(league_id, user_id, event_id, kind)
$$;

select pg_temp.run(1, pg_temp.play(1));
select pg_temp.run(6, pg_temp.cancel(1));
select is(pg_temp.race(1, pg_temp.play(2), 6, pg_temp.restore(1)), 'waited, ok',
  'the restoration waits for the card being played elsewhere');
select is(pg_temp.down(1), '2', '…and the card stays there, alone');

select pg_temp.run(2, pg_temp.play(3));
select pg_temp.run(6, pg_temp.cancel(3));
select is(pg_temp.race(6, pg_temp.restore(3), 2, pg_temp.play(4)), 'waited, FT045',
  'the card played elsewhere waits for the restoration, then is no longer in the hand');
select is(pg_temp.down(2), '3', '…it is down on the restored final, alone');

select pg_temp.run(3, pg_temp.play(5));
select pg_temp.run(6, pg_temp.cancel(5));
select pg_temp.run(3, pg_temp.play(6));
select pg_temp.run(6, pg_temp.cancel(6));
select is(pg_temp.race(6, pg_temp.restore(5), 6, pg_temp.restore(6)), 'waited, ok',
  'two finals restored at once follow each other');
select is(pg_temp.down(3), '5', '…and the card goes down again on the first one only');

select is(pg_temp.race(4, pg_temp.play(7), 4, pg_temp.play(8)), 'waited, FT045',
  'the same card played from two tabs waits, then is no longer in the hand');
select is(pg_temp.down(4), '7', '…it is down once');

-- « Chrono » can come back to the hand too: no unique index holds it, only this turn (#2785).
create function pg_temp.chrono(p_event int) returns text language sql as $$
  select format('select play_league_joker(%L, %L, ''chrono'', null, 11.0)',
                pg_temp.id('4', 1), pg_temp.id('2', p_event))
$$;
select is(pg_temp.race(5, pg_temp.chrono(7), 5, pg_temp.chrono(8)), 'waited, FT045',
  'so does a chrono');
select is(pg_temp.down(5), '7', '…it is down once');

-- Two players of a league never wait for each other (every card back in the hands first).
select dblink_exec('a', 'reset role');
select dblink_exec('a', format('delete from league_joker_plays where league_id = %L', pg_temp.id('4', 1)));
select dblink_exec('a', 'set role authenticated');
select is(pg_temp.race(1, pg_temp.play(7), 2, pg_temp.play(7)), 'did not wait, ok',
  'two players of a league play their cards at the same time');
select is(pg_temp.down(1) || pg_temp.down(2), '77', '…and both are down');

select dblink_exec('a', 'reset role');
select pg_temp.clean();
select is((select count(*) from competitions where slug = 'course2784')
          + (select count(*) from auth.users where email like 'course2784-%'), 0::bigint,
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
