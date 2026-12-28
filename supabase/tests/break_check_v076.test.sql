-- pgTAP: the attacks of the v0.76 break check that the database pushes back (#2621), on the figures
-- of an evening for the stories. admin_evening_story.test.sql plays the normal path; here, someone
-- who calls the function directly to read the trend early, to pass for an admin, to read a draft, or
-- to push a final over the minimum of predictions. Rolled back at the end.
begin;
select plan(29);

create function pg_temp.player(n int) returns uuid language sql immutable as
$$ select ('26210000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.athlete(n int) returns uuid language sql immutable as
$$ select ('26210000-aaaa-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.competition(n int) returns uuid language sql immutable as
$$ select ('26210000-cccc-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.event(n int) returns uuid language sql immutable as
$$ select ('26210000-eeee-0000-0000-00000000000' || n)::uuid $$;
create function pg_temp.sign_in(n int, aal text default 'aal2', extra jsonb default '{}')
returns void language sql as
$$ select set_config('request.jwt.claims', (jsonb_build_object('sub', pg_temp.player(n),
     'role', 'authenticated', 'aal', aal) || extra)::text, true) $$;
create function pg_temp.final(n int, p_day date default '2031-02-05') returns jsonb
language sql as $$
  select f from jsonb_array_elements(admin_evening_story('v076-attack', p_day) -> 'finals') f
  where f ->> 'event_id' = pg_temp.event(n)::text
$$;
grant execute on function pg_temp.player(int), pg_temp.sign_in(int, text, jsonb)
  to authenticated, anon;

-- 1 is the admin, 2 to 10 count. 11 to 14 are invented accounts, however their address is written;
-- 15 and 16 are blocked. 17 to 19 have a real address that only looks like an invented one.
insert into auth.users (id, email)
select pg_temp.player(n), case n
    when 11 then 'v076-11@example.test' when 12 then 'V076-12@EXAMPLE.TEST'
    when 13 then '  v076-13@example.test ' when 14 then 'v076+14@example.net@example.test'
    when 17 then 'v076-17@example.test.example' when 18 then 'v076-18@sub.example.test'
    when 19 then 'v076-19@example-test.example'
    else 'v076-' || n || '@players.example' end
from generate_series(1, 19) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, blocked_at)
select pg_temp.player(n), 'Attaque Story ' || n, now(), n = 1, case when n in (15, 16) then now() end
from generate_series(1, 19) n;

-- Competition 1 is public, 2 is a draft on the same evening.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  (pg_temp.competition(1), 'v076-attack', 'Attaque Stories', '2031-02-05', '2031-02-06', false),
  (pg_temp.competition(2), 'v076-attack-draft', 'Brouillon Secret', '2031-02-05', '2031-02-05', true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'v076-attack-' || n, 'Attaquée ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
-- 1 locks first, 2 stays open the same evening, 3 is the next evening and open, 4 is in the draft.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.event(v.n), pg_temp.competition(v.c), 'v076-attack-' || v.n, v.discipline, 'F',
       'final', v.starts_at::timestamptz, now() + interval '1 hour'
from (values (1, 1, '100 m', '2031-02-05 19:00+01'), (2, 1, '200 m', '2031-02-05 20:00+01'),
             (3, 1, '400 m', '2031-02-06 19:00+01'), (4, 2, '100 m', '2031-02-05 19:00+01'))
     as v(n, c, discipline, starts_at);
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(1, 4) e, generate_series(1, 4) a;

alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.player(p), e.id, e.competition_id, pg_temp.athlete(1), pg_temp.athlete(2),
       pg_temp.athlete(3)
from generate_series(2, 19) p, events e where e.id in (select pg_temp.event(generate_series(1, 4)));
insert into frenchtrack_picks (event_id, p1, p2, p3)
select pg_temp.event(n), pg_temp.athlete(4), pg_temp.athlete(3), pg_temp.athlete(2)
from generate_series(1, 2) n;
update events set lock_at = now() - interval '1 minute' where id in (pg_temp.event(1), pg_temp.event(4));

-- 1. Calling the function without being an admin --------------------------------------------------
create function pg_temp.attack() returns text language sql immutable as
$$ select 'select admin_evening_story(''v076-attack'', ''2031-02-05'')'::text $$;
grant execute on function pg_temp.attack() to authenticated, anon;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(pg_temp.attack(), '42501', null, 'a visitor is refused');
select set_config('request.jwt.claims', json_build_object('role', 'anon', 'aal', 'aal2',
  'sub', pg_temp.player(1))::text, true);
select throws_ok(pg_temp.attack(), '42501', null, 'so is one who names the admin');
set local role authenticated;
select pg_temp.sign_in(2);
select throws_ok(pg_temp.attack(), '42501', null,
  'a player is refused, a second factor of their own passed');
select pg_temp.sign_in(2, 'aal2', '{"is_admin": true, "user_metadata": {"is_admin": true, "role": "service_role"}}');
select throws_ok(pg_temp.attack(), '42501', null,
  'what a player writes in their own account data does not make them an admin');
select throws_ok(
  format('update profiles set is_admin = true where id = %L', pg_temp.player(2)), '42501', null,
  'nor can they write it in their profile');
select throws_ok($$select admin_evening_story('v076-unknown', '2031-02-05')$$, '42501', null,
  'the refusal is the same for an unknown competition');
select throws_ok($$select admin_evening_story('v076-attack-draft', '2031-02-05')$$, '42501', null,
  'and for a draft: it does not say that one exists');
select throws_ok($$select admin_evening_story(null, null)$$, '42501', null,
  'and with nothing asked');
reset role;

-- 2. The trend of a final before its lock ---------------------------------------------------------
select pg_temp.sign_in(1);
select is(pg_temp.final(2) -> 'counts', 'null'::jsonb,
  'an open final gives no figure next to a locked one');
select is(admin_evening_story('v076-attack', '2031-02-05') -> 'players', '12'::jsonb,
  'the players of the evening are those of the locked final');
delete from predictions where event_id = pg_temp.event(1) and user_id = pg_temp.player(2);
select is(admin_evening_story('v076-attack', '2031-02-05') -> 'players', '11'::jsonb,
  'a player of the open final only is not counted in the evening');
select is(pg_temp.final(2, '2031-02-06'), null, 'the next evening does not give the open final');
select is(pg_temp.final(3, '2031-02-06') -> 'counts', 'null'::jsonb,
  'and its own open final gives no figure either');
update events set status = 'finished' where id = pg_temp.event(2);
select is(pg_temp.final(2) -> 'counts', 'null'::jsonb,
  'a result entered before the lock does not open the figures');
update events set status = 'upcoming' where id = pg_temp.event(2);
select isnt(pg_temp.final(1) -> 'counts', 'null'::jsonb, 'the locked final gives its figures');
update events set lock_at = now() + interval '1 hour' where id = pg_temp.event(1);
select is(pg_temp.final(1) -> 'counts', 'null'::jsonb,
  'a final put back after its lock hides them again');
select is(admin_evening_story('v076-attack', '2031-02-05') -> 'players', '0'::jsonb,
  'and its players');
update events set lock_at = now() where id = pg_temp.event(1);
select isnt(pg_temp.final(1) -> 'counts', 'null'::jsonb,
  'the figures open at the very moment of the lock, when no prediction is accepted any more');

-- 3. Pushing a final over the minimum of predictions ----------------------------------------------
-- 3 to 10 and 17 to 19 are left: the invented and the blocked accounts add nothing.
select is(pg_temp.final(1) -> 'counts' -> 'predictions', '11'::jsonb,
  'an invented address does not count, in capitals, between spaces or with two @; a real one does');
select is(
  (select a -> 'first' from jsonb_array_elements(pg_temp.final(1) -> 'counts' -> 'athletes') a
   where a ->> 'athlete_id' = pg_temp.athlete(1)::text), '11'::jsonb,
  'nor does it move the number of players behind an athlete');
update profiles set blocked_at = now() where id = pg_temp.player(3);
select is(pg_temp.final(1) -> 'counts' -> 'predictions', '10'::jsonb,
  'a player blocked after the lock leaves the figures');
select throws_ok(
  format('insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
          values (%L, %L, %L, %L, %L, %L)', pg_temp.player(4), pg_temp.event(1),
         pg_temp.competition(1), pg_temp.athlete(1), pg_temp.athlete(2), pg_temp.athlete(3)),
  '23505', null, 'a player does not count twice on a final');

-- 4. A draft competition --------------------------------------------------------------------------
select is(admin_evening_story('v076-attack-draft', '2031-02-05'), null,
  'a draft says nothing, its final locked and predicted');
select ok(admin_evening_story('v076-attack', '2031-02-05')::text !~ 'Brouillon Secret|v076-attack-4',
  'nor does it show in another competition of the same evening');
update competitions set is_draft = true where id = pg_temp.competition(1);
select is(admin_evening_story('v076-attack', '2031-02-05'), null,
  'a competition put back to draft says nothing any more');
update competitions set is_draft = false where id = pg_temp.competition(1);

-- 5. Crafted arguments ----------------------------------------------------------------------------
select is(admin_evening_story(a.slug, '2031-02-05'), null, a.why || ' gives no evening')
from (values ('%', 'a wildcard'), (null, 'no competition')) a(slug, why);
select is(admin_evening_story('v076-attack', 'infinity'), null, 'nor does a day without end');
select is(admin_evening_story('v076-attack', null), null, 'nor does no day');

select * from finish();
rollback;
