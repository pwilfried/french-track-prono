-- pgTAP: « Ma sélection » published at the very moment another admin brings the championship forward
-- (#2525), with two real connections (dblink). Whichever comes first, the lock never ends up after
-- the start of the championship. Break check of v0.70 (#2512): the same for an event added, deleted
-- or imported, an import undone, a draft saved, a second publication, a championship deleted. The two connections commit: the test deletes what it created.
-- Run with `supabase test db`.
begin;
create extension if not exists dblink with schema extensions;
select plan(30);

-- What this test commits, removed before (a run cut short) and after. The admin log refuses it: its
-- append-only guard is off for this one transaction.
create function pg_temp.clean() returns void language sql as $$
  select dblink_exec('a', $sql$
    delete from competitions where slug like 'course2525-%';
    delete from athletes where slug like 'course2525-%';
    alter table admin_actions disable trigger append_only;
    delete from admin_actions where admin_id = 'e2525000-0000-0000-0000-000000000001';
    alter table admin_actions enable trigger append_only;
    delete from auth.users where id = 'e2525000-0000-0000-0000-000000000001';
  $sql$)
$$;

-- Two connections, `a` and `b`. The address of the server, not 127.0.0.1: dblink wants a password.
select dblink_connect(c, format('host=%s port=%s dbname=%s user=postgres password=postgres',
                                host(inet_server_addr()), inet_server_port(), current_database()))
from unnest(array['a', 'b']) c;
select pg_temp.clean();

-- The admin. Championships in 60 days, two events from the first day, a draft game locked in 40 days.
select dblink_exec('a', $sql$
  insert into auth.users (id, email)
  values ('e2525000-0000-0000-0000-000000000001', 'course2525@example.test');
  insert into profiles (id, pseudo, age_confirmed_at, is_admin)
  values ('e2525000-0000-0000-0000-000000000001', 'Arbitre Course2525', now(), true);
  insert into athletes (slug, name, country_code, gender)
  select 'course2525-' || n, 'Course2525 ' || n, 'FRA', 'F' from generate_series(1, 2) n;
  insert into competitions (slug, name, starts_on, ends_on)
  select 'course2525-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69
  from unnest(array['dates-first', 'dates-second', 'event-first', 'event-second', 'shift-first',
                    'shift-second', 'edits', 'add-first', 'add-second', 'import-first',
                    'import-second', 'undo-first', 'undo-second', 'remove', 'save-first',
                    'save-second', 'twice', 'gone']) s;
  insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
  select id, slug || '-' || n, n || '00 m', 'F', now() + interval '61 days',
         now() + interval '61 days', 'final'
  from competitions, generate_series(1, 2) n where slug like 'course2525-%';
  insert into national_team_games
    (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
     rare_below_percent, rare_min_players, final_points)
  select id, current_date - 5, now() + interval '40 days', 2, 0, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}'
  from competitions where slug like 'course2525-%';
$sql$);

-- « undo-… »: the first event was in 30 days, before the lock, until an import moves it.
select dblink_exec('a', $sql$
  update events set starts_at = now() + interval '30 days', lock_at = now() + interval '30 days'
  where slug in ('course2525-undo-first-1', 'course2525-undo-second-1', 'course2525-remove-1');
$sql$);

-- Both act as the admin, as through the API. A wait that never ends fails the test.
select dblink_exec(c, $sql$
  set statement_timeout = '20s';
  set request.jwt.claims = '{"sub": "e2525000-0000-0000-0000-000000000001", "role": "authenticated", "aal": "aal2"}';
  set role authenticated;
$sql$) from unnest(array['a', 'b']) c;
create temp table pids as
select c, pid from unnest(array['a', 'b']) c,
  lateral dblink(c, 'select pg_backend_pid()') t(pid int);

-- `a` runs the first action and keeps its transaction open; `b` sends the second one, which ends or
-- waits for `a`; then `a` commits. Returns whether `b` waited, and its error code (« ok »: none).
create function pg_temp.race(p_first text, p_second text) returns text language plpgsql as $$
declare
  v_waited boolean := false;
  v_outcome text := 'ok';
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
    perform * from dblink_get_result('b') t(x text);
  exception when others then
    v_outcome := sqlstate;
  end;
  perform * from dblink_get_result('b') t(x text);
  return case when v_waited then 'waited, ' else 'did not wait, ' end || v_outcome;
end $$;

create function pg_temp.publish(p_game text) returns text language sql as $$
  select format('select admin_publish_national_team(%L)', 'course2525-' || p_game)
$$;
create function pg_temp.dates(p_game text) returns text language sql as $$
  select format('select admin_update_competition(%L, %L, %L, null, null, current_date - 1, current_date + 8)',
                'course2525-' || p_game, 'Mondiaux ' || p_game, 'international')
$$;
create function pg_temp.event(p_game text, p_event int default 1) returns text language sql as $$
  select format('select admin_update_event(%L, %L, now() - interval ''1 hour'', now() - interval ''1 hour'', false, %L)',
                'course2525-' || p_game || '-' || p_event, 'final', 'Horaire avancé')
$$;
create function pg_temp.shift(p_game text) returns text language sql as $$
  select format('select admin_shift_competition_events(%L, -62)', 'course2525-' || p_game)
$$;
create function pg_temp.add(p_game text) returns text language sql as $$
  select format('select admin_add_event(%L, %L, ''800 m'', ''F'', ''final'', now() - interval ''1 hour'', now() - interval ''1 hour'')',
                'course2525-' || p_game, 'course2525-' || p_game || '-3')
$$;
create function pg_temp.import(p_game text) returns text language sql as $$
  select format($f$select admin_import_program(%L, jsonb_build_array(jsonb_build_object('new_slug', %L,
                  'discipline', '800 m', 'gender', 'F', 'starts_at', now() - interval '1 hour',
                  'lock_at', now() - interval '1 hour', 'entries', '[]'::jsonb)), '[]')$f$,
                'course2525-' || p_game, 'course2525-' || p_game || '-3')
$$;
-- An import that puts off the first event, by 31 days, then its undo.
create function pg_temp.import_later(p_game text) returns text language sql as $$
  select format($f$select admin_import_program(%L, jsonb_build_array(jsonb_build_object('slug', %L,
                  'move', true, 'discipline', '100 m', 'gender', 'F', 'starts_at', now() + interval '61 days',
                  'lock_at', now() + interval '61 days', 'entries', '[]'::jsonb)), '[]')$f$,
                'course2525-' || p_game, 'course2525-' || p_game || '-1')
$$;
create function pg_temp.undo(p_game text) returns text language sql as $$
  select format($f$select admin_undo_action((select id from admin_actions
                  where payload ->> 'action' = 'import_program' and payload ->> 'competition' = %L))$f$,
                'course2525-' || p_game)
$$;
create function pg_temp.remove(p_game text) returns text language sql as $$
  select format('select admin_delete_event(%L)', 'course2525-' || p_game || '-1')
$$;
-- The draft saved with a lock after the start of the championship.
create function pg_temp.save_late(p_game text) returns text language sql as $$
  select format($f$select admin_save_national_team(%L, current_date - 5, now() + interval '65 days',
                  2, 0, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}')$f$, 'course2525-' || p_game)
$$;
create function pg_temp.drop(p_game text) returns text language sql as $$
  select format('select admin_delete_competition(%L)', 'course2525-' || p_game)
$$;
create function pg_temp.published(p_game text) returns boolean language sql as $$
  select g.published_at is not null from national_team_games g
  join competitions c on c.id = g.competition_id where c.slug = 'course2525-' || p_game
$$;
-- The lock is the start of the championship, which has begun.
create function pg_temp.locked(p_game text) returns boolean language sql as $$
  select g.lock_at = private.championship_start(c.id) and g.lock_at < now()
  from national_team_games g join competitions c on c.id = g.competition_id
  where c.slug = 'course2525-' || p_game
$$;

-- The championship brought forward first: the publication waits, then is refused.
select is(pg_temp.race(pg_temp.dates('dates-first'), pg_temp.publish('dates-first')),
  'waited, FT115', 'the publication waits for the dates being changed, then is refused');
select ok(not pg_temp.published('dates-first'), 'the game stays a draft');
select is(pg_temp.race(pg_temp.event('event-first'), pg_temp.publish('event-first')),
  'waited, FT115', 'so it does for the time of the first event');
select ok(not pg_temp.published('event-first'), 'and the game stays a draft');
select is(pg_temp.race(pg_temp.shift('shift-first'), pg_temp.publish('shift-first')),
  'waited, FT115', 'so it does for events moved together');
select ok(not pg_temp.published('shift-first'), 'and the game stays a draft');

-- The game published first: the change waits, then brings the lock forward.
select is(pg_temp.race(pg_temp.publish('dates-second'), pg_temp.dates('dates-second')),
  'waited, ok', 'the dates wait for the game being published');
select ok(pg_temp.published('dates-second'), 'the game is published');
select ok(pg_temp.locked('dates-second'), 'and locked at the start of its first day');
select is(pg_temp.race(pg_temp.publish('event-second'), pg_temp.event('event-second')),
  'waited, ok', 'the time of an event waits for the game being published');
select ok(pg_temp.published('event-second'), 'the game is published');
select ok(pg_temp.locked('event-second'), 'and locked at the start of its first event');
select is(pg_temp.race(pg_temp.publish('shift-second'), pg_temp.shift('shift-second')),
  'waited, ok', 'events moved together wait for the game being published');
select ok(pg_temp.locked('shift-second'), 'and the game is locked at the start of the first one');

-- An event added, by hand or by an import.
select is(pg_temp.race(pg_temp.add('add-first'), pg_temp.publish('add-first')),
  'waited, FT115', 'the publication waits for an event being added, then is refused');
select is(pg_temp.race(pg_temp.publish('add-second'), pg_temp.add('add-second')),
  'waited, ok', 'an event added waits for the game being published');
select ok(pg_temp.locked('add-second'), 'and locks it at its start');
select is(pg_temp.race(pg_temp.import('import-first'), pg_temp.publish('import-first')),
  'waited, FT115', 'the publication waits for a program being imported, then is refused');
select is(pg_temp.race(pg_temp.publish('import-second'), pg_temp.import('import-second')),
  'waited, ok', 'a program imported waits for the game being published');
select ok(pg_temp.locked('import-second'), 'and locks it at its first event');

-- An import undone puts the first event back before the lock.
select * from dblink('a', pg_temp.import_later('undo-first')) t(x text);
select * from dblink('a', pg_temp.import_later('undo-second')) t(x text);
select is(pg_temp.race(pg_temp.undo('undo-first'), pg_temp.publish('undo-first')),
  'waited, FT115', 'the publication waits for an import being undone, then is refused');
select is(pg_temp.race(pg_temp.publish('undo-second'), pg_temp.undo('undo-second')),
  'waited, ok', 'an import undone waits for the game being published');
select is((select g.lock_at from national_team_games g join competitions c on c.id = g.competition_id
           where c.slug = 'course2525-undo-second'),
  (select starts_at from events where slug = 'course2525-undo-second-1'),
  'and brings its lock back to the first event');

-- The early event deleted: the game becomes ready to publish.
select is(pg_temp.race(pg_temp.remove('remove'), pg_temp.publish('remove')),
  'waited, ok', 'the publication waits for the early event being deleted, then goes through');

-- The game itself, from two tabs.
select is(pg_temp.race(pg_temp.save_late('save-first'), pg_temp.publish('save-first')),
  'waited, FT115', 'a lock saved too late at that moment is not published');
select is(pg_temp.race(pg_temp.publish('save-second'), pg_temp.save_late('save-second')),
  'waited, FT113', 'nor is it saved once the game is published');
select is(pg_temp.race(pg_temp.publish('twice'), pg_temp.publish('twice')),
  'waited, FT113', 'the game is published once');
select is(pg_temp.race(pg_temp.drop('gone'), pg_temp.publish('gone')),
  'waited, FT114', 'a championship deleted at that moment has no game to publish');

-- Only the publication is waited for: two admins still edit two events at once (no deadlock).
select is(pg_temp.race(pg_temp.event('edits', 1), pg_temp.event('edits', 2)),
  'did not wait, ok', 'two events of a championship change at the same time');

select dblink_exec('a', 'reset role');
select pg_temp.clean();
select is((select count(*) from competitions where slug like 'course2525-%'), 0::bigint,
  'the test leaves nothing behind');
select dblink_disconnect(c) from unnest(array['a', 'b']) c;

select * from finish();
rollback;
