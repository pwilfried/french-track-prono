-- pgTAP: the attacks of the v0.73 break check (#2307) the database pushes back, on the cancelled
-- finals (#2302, #2383), the records drawn from the results (#2304, #2396) and the prices read in
-- bulk (#2653). What the tests of these issues already replay is not here. Rolled back at the end.
begin;
select plan(46);

-- Players 1 to 3 of one league, 9 the admin. Event 1 is locked, 2 and 3 are tomorrow.
create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2307000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
-- Runs a request as the caller; its error code, « ok » without one.
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
-- The cards on an event as the caller reads them: « player:kind:back in the hand ».
create function pg_temp.cards(p_event int) returns text[] language sql as $$
  select coalesce(array_agg(right(user_id::text, 1) || ':' || kind || ':' || missed
                            order by user_id), '{}')
  from league_joker_plays_of(pg_temp.id('4', 1)) where event_id = pg_temp.id('2', p_event)
$$;
create function pg_temp.is_cancelled(p_event int) returns boolean language sql security definer as $$
  select cancelled_at is not null from events where id = pg_temp.id('2', p_event)
$$;
create function pg_temp.league_points(p_n int) returns bigint language sql security definer as $$
  select points from private.league_member_points(pg_temp.id('4', 1))
  where user_id = pg_temp.id('0', p_n)
$$;
create function pg_temp.recap(p_n int) returns text language sql security definer as $$
  select concat_ws('/', payload ->> 'points', payload ->> 'finals')
  from private.prediction_reminder_due(now())
  where kind = 'recap' and user_id = pg_temp.id('0', p_n)
$$;
-- The podium and the points of event 1, sent as the back-office does: 12 points for player 1, 24
-- with a « Double ».
create function pg_temp.send_result() returns void language sql as $$
  select admin_set_performances(pg_temp.id('2', 1), (
    select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.id('3', n), 'place', n))
    from generate_series(1, 3) n));
  select set_event_scores(pg_temp.id('2', 1), jsonb_build_array(jsonb_build_object(
    'user_id', pg_temp.id('0', 1), 'points', 12,
    'detail', jsonb_build_object('jokers', jsonb_build_object('double', 24)))));
$$;
grant execute on function pg_temp.id(text, int), pg_temp.act_as(int, text), pg_temp.attempt(text),
  pg_temp.cards(int), pg_temp.is_cancelled(int), pg_temp.league_points(int), pg_temp.recap(int),
  pg_temp.send_result() to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.id('0', n), 'break073-' || n || '@example.test' from unnest(array[1, 2, 3, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Break073 ' || n, now(), n = 9 from unnest(array[1, 2, 3, 9]) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/break073', pg_temp.id('0', 1), 'key', 'auth');
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', 1), 'break073', 'Break 073', d, d + 2
from (select (now() at time zone 'Europe/Paris')::date as d) today;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 1), 'break073-e' || n, '100 m', 'F', 'final', at, at
from (values (1, now()), (2, now() + interval '1 day'), (3, now() + interval '1 day')) as t(n, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'break073-' || n, 'Break Athlete ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 3) e, generate_series(1, 4) a;

alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 1),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from (values (1, 1), (2, 2), (1, 3), (2, 3)) as t(u, e);
alter table predictions enable trigger trg_prediction_lock;
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Break 073', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 3) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = pg_temp.id('4', 1);
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('4', 1), pg_temp.id('1', 1), now() - interval '2 days');
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), user_id, event_id from predictions
where competition_id = pg_temp.id('1', 1)
on conflict do nothing;
insert into league_jokers (league_id, kind)
select pg_temp.id('4', 1), k from unnest(array['double', 'sabotage']) k
on conflict do nothing;
insert into league_joker_plays (league_id, user_id, event_id, kind) values
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('2', 2), 'double');

-- 1. Without the right to --------------------------------------------------------------------------------
set local role anon;
select is(pg_temp.attempt($$select admin_cancel_event('break073-e1', 'weather')$$), '42501',
  'a visitor does not cancel a final');
select is(pg_temp.attempt($$select admin_restore_event('break073-e1')$$), '42501',
  'nor restores one');
select is(pg_temp.attempt($$select admin_every_athlete_participation()$$), '42501',
  'nor reads the participation of every athlete');
set local role authenticated;
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select admin_every_athlete_participation()$$), '42501',
  'a player does not either');
-- Refused or without effect: the state decides. No output, a lone « ok » would count as a test.
do $do$ begin
  perform pg_temp.attempt($$update events set status = 'finished', cancelled_at = now(),
    cancel_reason = 'weather' where slug = 'break073-e1'$$);
end $do$;
select is(pg_temp.is_cancelled(1), false, 'a player does not cancel a final by a direct write');
do $do$ begin
  perform pg_temp.attempt($$update league_joker_plays set returned_at = now()
    where user_id = auth.uid()$$);
end $do$;
select is(pg_temp.cards(1), array['1:double:false'],
  'nor takes their joker back by a direct write');
select is(pg_temp.attempt($$insert into athlete_records
    (athlete_id, discipline, kind, mark, mark_value, source, result_event_id)
  values (pg_temp.id('3', 1), '100 m', 'pr', '9.99', 9.99, 'results', pg_temp.id('2', 1))$$), '42501',
  'nor writes a record as if a result had set it');
select is(pg_temp.attempt($$select private.apply_result_to_records(pg_temp.id('3', 1),
  pg_temp.id('2', 1), '9.99', array['pr'])$$), '42501', 'nor draws one');
select pg_temp.act_as(9, 'aal1');
select is(pg_temp.attempt($$select admin_restore_event('break073-e1')$$), '42501',
  'an admin without the second factor does not restore a final');
select is(pg_temp.attempt($$select * from admin_event_cancellation(pg_temp.id('2', 1))$$), '42501',
  'nor reads what a cancellation changes');
reset role;
update profiles set is_admin = false where id = pg_temp.id('0', 9);
set local role authenticated;
select pg_temp.act_as(9);
select is(pg_temp.attempt($$select admin_cancel_event('break073-e1', 'weather')$$), '42501',
  'an admin removed since they signed in does not cancel a final');
select is(pg_temp.attempt($$select admin_cancel_competition_rest('break073', 'weather')$$), '42501',
  'nor the rest of a competition');
reset role;
update profiles set is_admin = true where id = pg_temp.id('0', 9);
set local role authenticated;

-- 2. Playing on a final cancelled before its lock -----------------------------------------------------------
select is(pg_temp.attempt($$select admin_cancel_event('break073-e2', 'weather')$$), 'ok',
  'the admin cancels a final still open');
select pg_temp.act_as(2);
select is(pg_temp.attempt($$update predictions set p1 = pg_temp.id('3', 4)
  where user_id = auth.uid() and event_id = pg_temp.id('2', 2)$$), 'FT139',
  'a podium already posed is not changed');
select is(pg_temp.attempt($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (auth.uid(), pg_temp.id('2', 2), pg_temp.id('3', 4), pg_temp.id('3', 2), pg_temp.id('3', 3))
  on conflict (user_id, event_id) do update set p1 = excluded.p1$$), 'FT139',
  'nor sent again, as the app does');
select pg_temp.act_as(1);
select isnt(pg_temp.attempt($$update predictions set event_id = pg_temp.id('2', 2)
  where user_id = auth.uid() and event_id = pg_temp.id('2', 3)$$), 'ok',
  'nor is the podium of another final moved to it');
select isnt(pg_temp.attempt($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 2),
  'sabotage', pg_temp.id('0', 2))$$), 'ok', 'a player without a podium plays no joker on it');
select pg_temp.act_as(2);
select is(pg_temp.attempt($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 2),
  'sabotage', pg_temp.id('0', 1))$$), 'FT139', 'nor does the one who posed one');
select is(pg_temp.cards(2), array['2:double:true'],
  'the attempt has not lost the card given back');
select pg_temp.act_as(1);
select is(pg_temp.cards(2), '{}', 'cancelled before its lock, it shows no card to the others');
select is((select count(*)::int from predictions where event_id = pg_temp.id('2', 2)), 0,
  'nor any podium');

-- 3. The lock moved while it is cancelled -------------------------------------------------------------------
select pg_temp.act_as(9);
select is(pg_temp.attempt($$select admin_cancel_event('break073-e1', 'other', 'Orage')$$), 'ok',
  'the admin cancels the locked final');
select is(pg_temp.attempt($$select admin_update_event('break073-e1', 'final',
  now() + interval '3 hours', now() + interval '3 hours', true, 'Erreur')$$), 'ok',
  'its lock can move');
select is(pg_temp.is_cancelled(1), true, 'it stays cancelled');
select pg_temp.act_as(3);
select is(pg_temp.attempt($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (auth.uid(), pg_temp.id('2', 1), pg_temp.id('3', 1), pg_temp.id('3', 2),
          pg_temp.id('3', 3))$$), 'FT139', '…and takes no podium, its lock ahead');
select pg_temp.act_as(9);
select admin_update_event('break073-e1', 'final', now(), now(), false, null);
select is(pg_temp.attempt($$select admin_shift_competition_events('break073', 0)$$), 'ok',
  'the competition can move too');
select is(pg_temp.is_cancelled(1) and pg_temp.is_cancelled(2), true, '…its finals stay cancelled');

-- 4. Cancelled and restored, over and over ------------------------------------------------------------------
select admin_restore_event('break073-e1');
select admin_cancel_event('break073-e1', 'weather');
select admin_restore_event('break073-e1');
select admin_cancel_event('break073-e1', 'no_finisher');
select admin_restore_event('break073-e1');
select is(pg_temp.cards(1), array['1:double:false'], 'the joker is down once, on the final');
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 3),
  'double')$$), 'FT045', '…so it is not played a second time');
select is(pg_temp.league_points(1), 0::bigint, 'and nobody has a point yet');

-- Restored, then run: the points, the joker and the recap are those of any final.
select pg_temp.act_as(9);
select is(pg_temp.attempt('select pg_temp.send_result()'), 'ok', 'the result is sent');
select is(pg_temp.league_points(1), 24::bigint, 'the points count, with the joker');
select is(pg_temp.recap(1), '12/1', 'the recap leaves');
select is(pg_temp.attempt($$select admin_cancel_event('break073-e1', 'weather')$$), 'FT061',
  'the final run is not cancelled any more');
select is(admin_cancel_competition_rest('break073', 'weather'), 1,
  '« le reste » only cancels the final left');
select is(pg_temp.league_points(1), 24::bigint, '…and takes no point away');
select admin_restore_event('break073-e2');
select admin_restore_event('break073-e3');

-- The result taken off, the final cancelled: no point is left; the joker is played elsewhere.
select admin_set_performances(pg_temp.id('2', 1), '[]');
select is(pg_temp.attempt($$select admin_cancel_event('break073-e1', 'weather')$$), 'ok',
  'its result taken off, it is cancelled');
select is(pg_temp.league_points(1), 0::bigint, 'the points of the result taken off are gone');
select pg_temp.act_as(1);
select is(pg_temp.attempt($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 3),
  'double')$$), 'ok', 'the joker given back is played on another final');
select pg_temp.act_as(9);
select admin_restore_event('break073-e1');
select pg_temp.send_result();
select is(pg_temp.league_points(1), 12::bigint,
  'restored and run, the final counts without the joker played elsewhere');
select pg_temp.act_as(1);
select is(pg_temp.cards(1) || pg_temp.cards(3), array['1:double:false'], 'one card, down once');

-- 5. A wrong mark under a cancellation -----------------------------------------------------------------------
select pg_temp.act_as(9);
select is(pg_temp.attempt($$select admin_set_performances(pg_temp.id('2', 3), jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.id('3', 4), 'place', 1, 'mark', '10.12')))$$), 'ok',
  'a result is typed on the wrong final');
select is((select string_agg(kind || ' ' || mark, ', ' order by kind) from athlete_records
           where athlete_id = pg_temp.id('3', 4)), 'pr 10.12, sb 10.12', 'its mark is a record');
select admin_set_performances(pg_temp.id('2', 3), '[]');
select is(pg_temp.attempt($$select admin_cancel_event('break073-e3', 'withdrawn')$$), 'ok',
  'the sheet emptied, the final is cancelled');
select is((select count(*)::int from athlete_records where athlete_id = pg_temp.id('3', 4)), 0,
  '…and leaves no record behind');
select is(pg_temp.attempt($$select admin_set_performances(pg_temp.id('2', 3), jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.id('3', 4), 'place', 1, 'mark', '10.12')))$$), 'FT139',
  'the old sheet sent again is refused');

select * from finish();
rollback;
