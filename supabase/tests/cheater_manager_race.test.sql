-- pgTAP: issue #2365 (v0.78 attack tests): two calls at the very same moment in a Manager league,
-- with two real connections (dblink): bids over the budget, a bid while the round closes, the same
-- card on two matchdays, the same free athlete signed twice, an account deleted while the round
-- closes, and two teams sent at once for a Manager express evening. After each one the credits and
-- the athletes of the league still add up.
-- The two connections commit: the test deletes what it created.
-- Run with `supabase test db`.
begin;
create extension if not exists dblink with schema extensions;
select plan(18);

-- What this test commits, removed before (a run cut short) and after.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    delete from manager_leagues where name like 'Course2365 %';
    delete from competitions where slug like 'course2365-%';
    delete from profiles where pseudo like 'Course2365 %';
    delete from auth.users where email like 'course2365-%@example.test';
    delete from athletes where slug like 'course2365-%';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

-- Four players; seven women on the 100 m, 10 credits each (20 for the 7th).
-- League 1: mercato open for an hour, 100 credits, round 1 of 48 h.
-- League 2: mercato closed, two matchdays to come (1 against 2, 3 against 4). Teams: 1 has athletes
-- 1 and 2, 2 has 3, 3 has 4; 5, 6 and 7 are free.
select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  select ('c2365000-0000-0000-0000-00000000000' || n)::uuid, 'course2365-' || n || '@example.test'
  from generate_series(1, 4) n;
  insert into auth.sessions (id, user_id)
  values ('c2365000-0000-0000-0000-000000000004', 'c2365000-0000-0000-0000-000000000004');
  insert into profiles (id, pseudo, age_confirmed_at)
  select ('c2365000-0000-0000-0000-00000000000' || n)::uuid, 'Course2365 ' || n, now()
  from generate_series(1, 4) n;
  insert into athletes (id, slug, name, country_code, gender, manager_price)
  select ('c2365000-0000-0000-00aa-00000000000' || n)::uuid, 'course2365-' || n,
         'Demo Mercato ' || chr(64 + n), 'FRA', 'F', case n when 7 then 20 else 10 end
  from generate_series(1, 7) n;
  insert into athlete_disciplines (athlete_id, discipline, is_primary)
  select id, '100 m', true from athletes where slug like 'course2365-%';
  insert into competitions (id, slug, name, starts_on, ends_on)
  select ('c2365000-0000-0000-00cc-00000000000' || n)::uuid, 'course2365-' || n,
         'Meeting Course2365 ' || n, current_date + 20 * n, current_date + 20 * n
  from generate_series(1, 2) n;
  insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
  select ('c2365000-0000-0000-00ee-00000000000' || n)::uuid,
         ('c2365000-0000-0000-00cc-00000000000' || n)::uuid, 'course2365-' || n, '100 m', 'F',
         now() + n * interval '20 days', now() + n * interval '20 days'
  from generate_series(1, 2) n;
  -- Two more finals on the first day, for the express evening.
  insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
  select ('c2365000-0000-0000-00ee-00000000000' || n)::uuid, 'c2365000-0000-0000-00cc-000000000001',
         'course2365-' || n, d, 'F', now() + interval '20 days', now() + interval '20 days'
  from (values (3, '200 m'), (4, '400 m')) t(n, d);
  insert into entries (event_id, athlete_id)
  select e.id, a.id from events e, athletes a
  where e.slug like 'course2365-%' and a.slug like 'course2365-%';
  insert into competition_athletes (competition_id, athlete_id)
  select c.id, a.id from competitions c, athletes a
  where c.slug like 'course2365-%' and a.slug like 'course2365-%'
  on conflict do nothing;

  insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
  select ('c2365000-0000-0000-00ff-00000000000' || n)::uuid, 'Course2365 ' || n,
         'c2365000-0000-0000-0000-000000000001',
         '{"budget": 100, "minTeamSize": 1, "lineup": {"max": 2, "bench": 1, "perFamily": 2, "families": 3},
           "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24},
           "quotas": [{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 5}]}',
         array['c2365000-0000-0000-00cc-000000000001',
               'c2365000-0000-0000-00cc-000000000002']::uuid[],
         now() - interval '1 hour'
  from generate_series(1, 2) n;
  insert into manager_members (league_id, user_id)
  select ('c2365000-0000-0000-00ff-00000000000' || l)::uuid,
         ('c2365000-0000-0000-0000-00000000000' || n)::uuid
  from generate_series(1, 2) l, generate_series(1, 4) n;
  insert into manager_rounds (league_id, round, ends_at)
  values ('c2365000-0000-0000-00ff-000000000002', 1, now());
  insert into manager_awards (league_id, athlete_id, user_id, amount, round)
  select 'c2365000-0000-0000-00ff-000000000002', ('c2365000-0000-0000-00aa-00000000000' || a)::uuid,
         ('c2365000-0000-0000-0000-00000000000' || p)::uuid, 30, 1
  from (values (1, 1), (2, 1), (3, 2), (4, 3)) t(a, p);
  insert into manager_matchdays (league_id, round, competition_id, bonus)
  select 'c2365000-0000-0000-00ff-000000000002', n,
         ('c2365000-0000-0000-00cc-00000000000' || n)::uuid, false
  from generate_series(1, 2) n;
  insert into manager_fixtures (league_id, round, home_id, away_id)
  select 'c2365000-0000-0000-00ff-000000000002', n,
         ('c2365000-0000-0000-0000-00000000000' || h)::uuid,
         ('c2365000-0000-0000-0000-00000000000' || (h + 1))::uuid
  from generate_series(1, 2) n, unnest(array[1, 3]) h;
  update manager_leagues set mercato_closed_at = now()
  where id = 'c2365000-0000-0000-00ff-000000000002';

  -- An express evening of three finals, 12 credits: on the first one, athlete 1 costs 5, athlete 2
  -- costs 10; on the two others, athlete 3 costs 1.
  insert into express_evenings (id, competition_id, budget, event_count)
  values ('c2365000-0000-0000-00ef-000000000001', 'c2365000-0000-0000-00cc-000000000001', 12, 3);
  insert into express_events (evening_id, event_id, position)
  select 'c2365000-0000-0000-00ef-000000000001', ('c2365000-0000-0000-00ee-00000000000' || e)::uuid, e
  from unnest(array[1, 3, 4]) e;
  insert into express_prices (evening_id, event_id, athlete_id, price)
  select 'c2365000-0000-0000-00ef-000000000001', ('c2365000-0000-0000-00ee-00000000000' || e)::uuid,
         ('c2365000-0000-0000-00aa-00000000000' || a)::uuid, p
  from (values (1, 1, 5), (1, 2, 10), (3, 3, 1), (4, 3, 1)) t(e, a, p);
  update express_evenings set published_at = now(), lock_at = now() + interval '20 days'
  where id = 'c2365000-0000-0000-00ef-000000000001';
$sql$);

-- Both act through the API. A wait that never ends fails the test.
select dblink_exec(c, $$set statement_timeout = '20s'$$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

-- A player by number; 0: the job of the database, which runs without a role of the API.
create function pg_temp.act_as(p_conn text, p_user int) returns void language plpgsql as $$
begin
  perform dblink_exec(p_conn, 'reset role');
  perform dblink_exec(p_conn, format('set request.jwt.claims = %L', json_build_object(
    'sub', 'c2365000-0000-0000-0000-00000000000' || p_user,
    'session_id', 'c2365000-0000-0000-0000-00000000000' || p_user,
    'role', 'authenticated', 'aal', 'aal2')));
  if p_user > 0 then
    perform dblink_exec(p_conn, 'set role authenticated');
  end if;
end $$;
-- The calls of the app, by numbers.
create function pg_temp.call(p_what text, p_league int, p_rest text default '') returns text
language sql as $$
  select format('select %s(%L%s)::text', p_what,
                'c2365000-0000-0000-00ff-00000000000' || p_league, p_rest)
$$;
create function pg_temp.a(n int) returns text language sql as $$
  select format(', %L', 'c2365000-0000-0000-00aa-00000000000' || n)
$$;
create function pg_temp.c(n int) returns text language sql as $$
  select format(', %L', 'c2365000-0000-0000-00cc-00000000000' || n)
$$;
create function pg_temp.express(p_athlete int) returns text language sql as $$
  select format('select save_express_team(%L, %L)::text', 'c2365000-0000-0000-00ef-000000000001',
    (select jsonb_agg(jsonb_build_object(
              'event_id', 'c2365000-0000-0000-00ee-00000000000' || e,
              'athlete_id', 'c2365000-0000-0000-00aa-00000000000' || a))
     from (values (1, p_athlete), (3, 3), (4, 3)) t(e, a)))
$$;

-- `a` runs the first action and keeps its transaction open; `b` sends the second one, which ends or
-- waits for `a`; then `a` commits. Returns whether `b` waited, and its error code (« ok »: none).
-- `p_before`: what moves the clock in the transaction of `a`, out of sight of the job of the database.
create function pg_temp.race(p_user_a int, p_first text, p_user_b int, p_second text,
                             p_before text default null)
returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text := 'ok';
begin
  perform pg_temp.act_as('a', p_user_a);
  perform pg_temp.act_as('b', p_user_b);
  perform dblink_exec('a', 'begin');
  if p_before is not null then perform dblink_exec('a', p_before); end if;
  perform * from dblink('a', p_first) t(x text);
  perform dblink_send_query('b', p_second);
  for i in 1..400 loop
    -- Directly, or behind the job `manager-rounds`, itself waiting for `a` on the same row.
    v_waited := exists (
      select 1 from unnest(pg_blocking_pids((select p.pid from pids p where c = 'b'))) x
      where (select p.pid from pids p where c = 'a') = any (x || pg_blocking_pids(x)));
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

-- What a league holds: athletes won « player:athlete:credits », then bids running, by number.
create function pg_temp.won(p_league int) returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 1) || ':' || right(athlete_id::text, 1) || ':'
                             || amount, ' ' order by user_id, athlete_id), 'nothing')
  from manager_awards where league_id = ('c2365000-0000-0000-00ff-00000000000' || p_league)::uuid
$$;
create function pg_temp.bids(p_league int) returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 1) || ':' || right(athlete_id::text, 1) || ':'
                             || amount, ' ' order by user_id, athlete_id), 'nothing')
  from manager_bids where league_id = ('c2365000-0000-0000-00ff-00000000000' || p_league)::uuid
$$;
-- The accounts of both leagues: nobody spends or reserves over the budget, and every athlete won
-- belongs to one participant.
create function pg_temp.accounts() returns text language sql as $$
  select coalesce(string_agg(x, ', '), 'sound') from (
    select 'over the budget: ' || m.user_id as x
    from manager_members m join manager_leagues l on l.id = m.league_id
    where l.name like 'Course2365 %'
      and (select coalesce(sum(amount), 0) from manager_awards w
           where w.league_id = m.league_id and w.user_id = m.user_id)
        + (select coalesce(sum(amount), 0) from manager_bids b
           where b.league_id = m.league_id and b.user_id = m.user_id) > 100
    union all
    select 'two owners: ' || athlete_id from manager_awards w
    join manager_leagues l on l.id = w.league_id where l.name like 'Course2365 %'
    group by league_id, athlete_id having count(*) > 1
    union all
    select 'an athlete of nobody: ' || w.athlete_id from manager_awards w
    join manager_leagues l on l.id = w.league_id where l.name like 'Course2365 %'
      and not exists (select 1 from manager_members m
                      where m.league_id = w.league_id and m.user_id = w.user_id)) t
$$;

-- Two tabs, 60 credits each out of 100.
select is(pg_temp.race(1, pg_temp.call('place_manager_bid', 1, pg_temp.a(1) || ', 60'),
                       1, pg_temp.call('place_manager_bid', 1, pg_temp.a(2) || ', 60')),
  'waited, FT018', 'of two bids sent at once over the budget, the second one is refused');
select is(pg_temp.bids(1), '1:1:60', 'the first one is kept');
select is(pg_temp.race(2, pg_temp.call('place_manager_draft', 1, pg_temp.a(5) || ', 90'),
                       2, pg_temp.call('validate_manager_draft', 1)),
  'waited, ok', 'a draft validated while a line is being written waits for it');
select is(pg_temp.bids(1), '1:1:60 2:5:90', 'and takes it');

-- The round closes while a bid comes in. Player 3 offered 61 on athlete 1, player 1 only 60.
select pg_temp.act_as('a', 3);
select * from dblink('a', pg_temp.call('place_manager_bid', 1, pg_temp.a(1) || ', 61')) t(x text);
create function pg_temp.round_over() returns text language sql as $$
  select 'update manager_leagues set mercato_opened_at = now() - interval ''48 hours''
          where id = ''c2365000-0000-0000-00ff-000000000001'''
$$;
select is(pg_temp.race(0, 'select private.close_manager_rounds()::text',
                       1, pg_temp.call('place_manager_bid', 1, pg_temp.a(1) || ', 62'),
                       pg_temp.round_over()),
  'waited, FT019', 'a bid sent while the round closes waits, then the athlete is gone');
select is(pg_temp.won(1), '2:5:90 3:1:61', 'the best bid of the round won, not the late one');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up after the round');

-- An account deleted while the round closes.
select pg_temp.act_as('a', 4);
select * from dblink('a', pg_temp.call('place_manager_bid', 1, pg_temp.a(3) || ', 50')) t(x text);
select is(pg_temp.race(4, 'select delete_my_account()::text',
                       1, pg_temp.call('place_manager_bid', 1, pg_temp.a(3) || ', 10')),
  'waited, ok', 'a bid sent while an account is being deleted waits for it');
select is(pg_temp.won(1) || ' / ' || pg_temp.bids(1), '2:5:90 3:1:61 / 1:3:10', 'its bids are gone');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up after the departure');

-- The same card on two matchdays, the same free athlete signed twice, in league 2.
select is(pg_temp.race(1, pg_temp.call('play_manager_joker', 2, pg_temp.c(1) || ', ''captain''' || pg_temp.a(1)),
                       1, pg_temp.call('play_manager_joker', 2, pg_temp.c(2) || ', ''captain''' || pg_temp.a(1))),
  'waited, 23505', 'the same card put down on two matchdays at once goes down once');
select is((select count(*)::int from manager_joker_plays
           where league_id = 'c2365000-0000-0000-00ff-000000000002'), 1, 'one card is down');
select is(pg_temp.race(1, pg_temp.call('sign_manager_express_transfer', 2, pg_temp.a(1) || pg_temp.a(5)),
                       1, pg_temp.call('sign_manager_express_transfer', 2, pg_temp.a(2) || pg_temp.a(6))),
  'waited, FT045', 'two transfers signed at once from two tabs: one goes through');
select is(pg_temp.race(2, pg_temp.call('sign_manager_express_transfer', 2, pg_temp.a(3) || pg_temp.a(1)),
                       3, pg_temp.call('sign_manager_express_transfer', 2, pg_temp.a(4) || pg_temp.a(1))),
  'waited, FT060', 'two players sign the same free athlete at once: one gets them');
select is(pg_temp.won(2), '1:2:30 1:5:10 2:1:10 3:4:30', 'the one refused keeps the athlete they let go');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up after the transfers');

-- Manager express: two teams from two tabs.
select is(pg_temp.race(1, pg_temp.express(1), 1, pg_temp.express(2)), 'waited, ok',
  'two express teams sent at once follow each other');
select is((select spent || ':' || (select string_agg(right(athlete_id::text, 1), ' ' order by event_id)
                                   from express_picks p where p.evening_id = t.evening_id)
           from express_teams t where evening_id = 'c2365000-0000-0000-00ef-000000000001'), '12:2 3 3', 'one team is left, the last one, with its own credits');
select * from finish();
select pg_temp.act_as('a', 0);
select pg_temp.clean();
