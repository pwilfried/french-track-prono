-- pgTAP: a final that did not take place (#2302). Players and admin: 1 to 3 players of one league,
-- 9 admin. One competition: event 1 (locked, predicted by 1 to 3, jokers on it, never run),
-- event 2 (locked, same evening, scored for player 1), event 3 (open), event 4 (open, locks in half
-- an hour, « prono oublié » of player 1), event 5 (a heat). Rolled back at the end.
begin;
select plan(67);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2302000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'cancel2302-' || n || '@example.test' from unnest(array[1, 2, 3, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Cancel2302 ' || n, now(), n = 9 from unnest(array[1, 2, 3, 9]) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/cancel2302-' || n, pg_temp.id('0', n), 'key', 'auth'
from generate_series(1, 3) n;

insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.id('1', 1), 'cancel2302', 'Cancel 2302', current_date, current_date + 2);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 1), 'cancel2302-e' || n, '100 m', 'F', round, starts, lock
from (values (1, 'final', now(), now() - interval '1 hour'),
             (2, 'final', now(), now() - interval '1 hour'),
             (3, 'final', now() + interval '1 day', now() + interval '1 day'),
             (4, 'final', now() + interval '30 minutes', now() + interval '30 minutes'),
             (5, 'series', now(), now() - interval '1 hour')) as t(n, round, starts, lock);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'cancel2302-' || n, 'Cancel Athlete ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a)
from generate_series(1, 5) e, generate_series(1, 4) a;

alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 1),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from (values (1, 1), (2, 1), (3, 1), (1, 2), (1, 3), (2, 3)) as t(u, e);
alter table predictions enable trigger trg_prediction_lock;

insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Cancel 2302', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 3) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = pg_temp.id('4', 1);
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('4', 1), pg_temp.id('1', 1), now() - interval '2 days');
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), p.user_id, p.event_id from predictions p
where p.competition_id = pg_temp.id('1', 1)
on conflict do nothing;
-- On event 1: « Double » of player 1, « Espion » of player 2, a sabotage of player 3 on player 1.
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, spy_trend) values
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double', null, null),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('2', 1), 'spy', null, '[]'),
  (pg_temp.id('4', 1), pg_temp.id('0', 3), pg_temp.id('2', 1), 'sabotage', pg_temp.id('0', 1), null);

-- Two Manager teams line up an athlete of event 1; the athlete of the second ran the heat.
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values (pg_temp.id('5', 1), 'Cancel 2302', pg_temp.id('0', 1), '{}', array[pg_temp.id('1', 1)],
        now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id)
select pg_temp.id('5', 1), pg_temp.id('0', u) from generate_series(1, 2) u;
alter table manager_lineups disable trigger trg_manager_lineup_lock;
alter table manager_lineup_entries disable trigger trg_manager_lineup_entry_lock;
insert into manager_lineups (league_id, competition_id, user_id, athlete_ids)
select pg_temp.id('5', 1), pg_temp.id('1', 1), pg_temp.id('0', u), array[pg_temp.id('3', u)]
from generate_series(1, 2) u;
insert into manager_lineup_entries (league_id, competition_id, user_id, athlete_id, role, slot,
                                    discipline)
select pg_temp.id('5', 1), pg_temp.id('1', 1), pg_temp.id('0', u), pg_temp.id('3', u), 'starter', 1,
       '100 m' from generate_series(1, 2) u;
alter table manager_lineups enable trigger trg_manager_lineup_lock;
alter table manager_lineup_entries enable trigger trg_manager_lineup_entry_lock;
insert into event_performances (event_id, athlete_id, status, mark)
values (pg_temp.id('2', 5), pg_temp.id('3', 2), 'ok', '11.20');
insert into results (event_id, athlete_id, rank) values (pg_temp.id('2', 5), pg_temp.id('3', 2), 1);

-- « Battez FrenchTrack » on event 1.
insert into frenchtrack_picks (event_id, p1, p2, p3)
values (pg_temp.id('2', 1), pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3));

-- Event 2 was run and scored.
insert into results (event_id, athlete_id, rank)
select pg_temp.id('2', 2), pg_temp.id('3', n), n from generate_series(1, 3) n;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
values (pg_temp.id('0', 1), pg_temp.id('1', 1), pg_temp.id('2', 2), 'prediction', 9, 'prediction');

create function pg_temp.as_user(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
create function pg_temp.due(p_kind text) returns int[] language sql security definer as $$
  select coalesce(array_agg(right(d.user_id::text, 1)::int order by d.user_id), '{}')
  from private.push_judged(now()) d
  where d.kind = p_kind and d.user_id::text like 'c2302000-%'
$$;
create function pg_temp.recap(p_n int) returns text language sql security definer as $$
  select concat_ws('/', payload ->> 'points', payload ->> 'finals')
  from private.prediction_reminder_due(now()) where kind = 'recap' and user_id = pg_temp.id('0', p_n)
$$;
-- The jokers down on event 1, as the league reads them: « kind:back in the hand ».
create function pg_temp.cards() returns text[] language sql security definer as $$
  select coalesce(array_agg(kind || ':' || missed order by kind), '{}')
  from league_joker_plays_of(pg_temp.id('4', 1)) where event_id = pg_temp.id('2', 1)
$$;
grant execute on function pg_temp.id(text, int), pg_temp.as_user(int, text), pg_temp.due(text),
  pg_temp.recap(int), pg_temp.cards() to authenticated, anon;

-- Rights --------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_proc p
           where p.proname in ('admin_cancel_event', 'admin_restore_event', 'admin_event_cancellation')
             and not has_function_privilege('anon', p.oid, 'execute')
             and has_function_privilege('authenticated', p.oid, 'execute')), 3,
  'a visitor calls none of the three functions');
select is((select count(*)::int from pg_proc p
           where p.proname = 'refuse_cancelled_event'
             and not has_function_privilege('authenticated', p.oid, 'execute')), 1,
  'nobody calls the trigger');
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'weather')$$, '42501', null,
  'a player cannot cancel an event');
select throws_ok($$select admin_restore_event('cancel2302-e1')$$, '42501', null,
  'a player cannot restore an event');
select throws_ok($$select * from admin_event_cancellation(pg_temp.id('2', 1))$$, '42501', null,
  'a player does not read what a cancellation changes');
select pg_temp.as_user(9, 'aal1');
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'weather')$$, '42501', null,
  'an admin without the second factor cannot cancel an event');

-- What is refused ---------------------------------------------------------------------------------
select pg_temp.as_user(9);
select throws_ok($$select admin_delete_event('cancel2302-e1')$$, 'FT008', null,
  'a predicted event is never deleted');
select throws_ok($$select admin_cancel_event('cancel2302-none', 'weather')$$, 'FT004', null,
  'an unknown event');
select throws_ok($$select admin_cancel_event('cancel2302-e1', null)$$, '22023', null,
  'a cancellation needs a reason');
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'boredom')$$, '22023', null,
  'the reason is one of the four');
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'other', '  ')$$, '22023', null,
  'another reason is written');
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'other', repeat('a', 81))$$, '22023',
  null, '…in 80 characters at most');
select throws_ok($$select admin_cancel_event('cancel2302-e5', 'weather')$$, '22023', null,
  'a heat is not cancelled');
select throws_ok($$select admin_cancel_event('cancel2302-e2', 'weather')$$, 'FT061', null,
  'an event with a result is not cancelled');
select results_eq($$select * from admin_event_cancellation(pg_temp.id('2', 1))$$,
  $$values (3, 3, 1)$$, 'the effects are counted before: players, jokers, Manager teams');

-- Before: the evening waits -----------------------------------------------------------------------
select is(pg_temp.recap(1), null, 'no recap while the final has no result');
select is(pg_temp.due('forgotten'), array[1, 2, 3], 'the players forgot event 4');
select is(pg_temp.due('sabotaged'), array[1], 'player 1 would be told of the sabotage');
reset role;
select is(private.league_in_progress(pg_temp.id('4', 1)), true, 'the league waits for the points');
set local role authenticated;

-- Cancelled -----------------------------------------------------------------------------------------
select lives_ok($$select admin_cancel_event('cancel2302-e1', 'other', ' Piste inondée ')$$,
  'an admin cancels a predicted event');
select throws_ok($$select admin_cancel_event('cancel2302-e1', 'weather')$$, 'FT139', null,
  'it is cancelled once');
select results_eq($$select status::text, cancelled_at is not null, cancel_reason, cancel_note
                    from events where slug = 'cancel2302-e1'$$,
  $$values ('finished', true, 'other', 'Piste inondée')$$,
  'it counts as finished, with its reason');
select results_eq($$select action, reason, event_id, payload from admin_actions
                    where action = 'cancel_event' and event_id = pg_temp.id('2', 1)$$,
  $$values ('cancel_event', 'Piste inondée', pg_temp.id('2', 1),
            '{"players": 3, "jokers": 3, "teams": 1}'::jsonb)$$,
  'the history has the cancellation, why, and what it changed');
select results_eq($$select * from admin_event_cancellation(pg_temp.id('2', 1))$$,
  $$values (3, 3, 1)$$, 'the page still says what it changed');
select is((select count(*)::int from predictions where event_id = pg_temp.id('2', 1)), 3,
  'the podiums stay');
select is((select count(*)::int from score_events where event_id = pg_temp.id('2', 1)), 0,
  'nobody scores');
select is(pg_temp.recap(1), '9/1', 'the recap leaves, with the final that was run');
select is(pg_temp.recap(2), null, 'an evening with only cancelled finals has no recap');
select is(pg_temp.due('sabotaged'), '{}', 'a sabotage given back is not told');
select is((select count(*)::int from frenchtrack_challenges(season_of(current_date))
           where slug = 'cancel2302-e1'), 0, 'nor is it a challenge of FrenchTrack any more');
reset role;
select is(private.league_in_progress(pg_temp.id('4', 1)), false, 'the league waits no more');
select is(private.event_scored(pg_temp.id('2', 1)), true, 'a cancelled final counts as scored');
select is(private.competition_complete(pg_temp.id('1', 1)), false, 'other events have no result');
set local role authenticated;

-- Refused while cancelled ---------------------------------------------------------------------------
select throws_ok($$select set_results(pg_temp.id('2', 1), jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.id('3', 1), 'rank', 1)))$$, 'FT139', null,
  'no result on a cancelled event');
select throws_ok($$select admin_set_performances(pg_temp.id('2', 1), jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.id('3', 1), 'status', 'dns')))$$, 'FT139', null,
  'no results sheet either');
select throws_ok($$insert into results (event_id, athlete_id, rank)
  values (pg_temp.id('2', 1), pg_temp.id('3', 1), 1)$$, 'FT139', null, 'nor by a direct write');
-- A computation already under way when another admin cancels (#2768).
select throws_ok($$select set_event_scores(pg_temp.id('2', 1), jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.id('0', 1), 'points', 20)))$$, 'FT139', null,
  'no points on a cancelled event');
select throws_ok($$select set_event_scores(pg_temp.id('2', 1), '[]')$$, 'FT139', null,
  '…even without a line');
select is((select count(*)::int from score_events where event_id = pg_temp.id('2', 1))
          + (select count(*)::int from admin_actions
             where action = 'run_scoring' and event_id = pg_temp.id('2', 1)), 0,
  '…and nothing is written, the history included');
-- The points of FrenchTrack come in a second write (#2784).
select throws_ok($$select admin_set_frenchtrack_points(pg_temp.id('2', 1), 20)$$, 'FT139', null,
  'nor does FrenchTrack take points on it');
reset role;
select is((select row(points, scored_at)::text from frenchtrack_picks
           where event_id = pg_temp.id('2', 1)), '(,)', '…and nothing is written');
set local role authenticated;
select lives_ok($$select admin_cancel_event('cancel2302-e4', 'withdrawn')$$,
  'a final still open is cancelled too');
select is(pg_temp.due('forgotten'), '{}', 'no « prono oublié » for it');
select pg_temp.as_user(1);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (auth.uid(), pg_temp.id('2', 4), pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3))$$,
  'FT139', null, 'no podium on a cancelled event');
select is(pg_temp.cards(), array['double:true', 'spy:true'],
  'the jokers are back in the hands, the spy too, the sabotage said to nobody');
select lives_ok($$select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', 3), 'double')$$,
  'the « Double » given back is played again');
select throws_ok($$insert into league_joker_plays (league_id, user_id, event_id, kind)
  values (pg_temp.id('4', 1), auth.uid(), pg_temp.id('2', 3), 'double')$$, '42501', null,
  'a card is still never written directly');

-- A podium of an event cancelled before its lock is not taken off either.
reset role;
select throws_ok($$insert into league_joker_plays (league_id, user_id, event_id, kind)
  values (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('2', 4), 'double')$$, 'FT139', null,
  'no joker on a cancelled event');
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
values (pg_temp.id('0', 3), pg_temp.id('2', 4), pg_temp.id('1', 1),
        pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3));
alter table predictions enable trigger trg_prediction_lock;
set local role authenticated;
select pg_temp.as_user(3);
delete from predictions where event_id = pg_temp.id('2', 4) and user_id = auth.uid();
select is((select count(*)::int from predictions
           where event_id = pg_temp.id('2', 4) and user_id = auth.uid()), 1,
  'a podium on a cancelled event stays');

-- Restored ------------------------------------------------------------------------------------------
select pg_temp.as_user(9);
select lives_ok($$select admin_restore_event('cancel2302-e1')$$, 'an admin restores the event');
select lives_ok($$select admin_restore_event('cancel2302-e1')$$, 'restoring twice changes nothing');
select is((select count(*)::int from admin_actions
           where action = 'restore_event' and event_id = pg_temp.id('2', 1)), 1,
  'the history has it once');
select results_eq($$select status::text, cancelled_at, cancel_reason, cancel_note, lock_at < now()
                    from events where slug = 'cancel2302-e1'$$,
  $$values ('upcoming', null::timestamptz, null::text, null::text, true)$$,
  'nothing is left of the cancellation, and the lock stays past');
select pg_temp.as_user(2);
select is(pg_temp.cards(), array['spy:false'],
  'the spy is down again; the « Double » played again elsewhere stays there');
select pg_temp.as_user(1);
select results_eq($$select kind, missed from league_joker_plays_of(pg_temp.id('4', 1))
                    where event_id = pg_temp.id('2', 3)$$,
  $$values ('double', false)$$, 'the « Double » of the other event has not moved');
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (auth.uid(), pg_temp.id('2', 1), pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 4))$$,
  'P0001', null, 'the lock does not open again');
select is(pg_temp.recap(1), null, 'the recap waits for the result again');
select pg_temp.as_user(9);
select lives_ok($$select admin_restore_event('cancel2302-e4')$$, 'the open final is restored');
select pg_temp.as_user(1);
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (auth.uid(), pg_temp.id('2', 4), pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3))$$,
  '…and takes podiums again before its lock');

-- The same card given back by two events, restored one after the other -------------------------------
select pg_temp.as_user(9);
select admin_cancel_event('cancel2302-e1', 'weather');
reset role;
-- « Espion » of player 2, played again on event 3, given back there too.
insert into league_joker_plays (league_id, user_id, event_id, kind, spy_trend)
values (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('2', 3), 'spy', '[]');
set local role authenticated;
select admin_cancel_event('cancel2302-e3', 'no_finisher');
select admin_restore_event('cancel2302-e1');
select lives_ok($$select admin_restore_event('cancel2302-e3')$$,
  'a card given back by two events goes down once');
select results_eq($$select event_id from league_joker_plays_of(pg_temp.id('4', 1))
                    where user_id = pg_temp.id('0', 2) and kind = 'spy'$$,
  $$values (pg_temp.id('2', 1))$$, '…on the first one restored');

-- The results are accepted again, and a whole competition is complete without the cancelled ones.
select lives_ok($$select set_results(pg_temp.id('2', 1), jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.id('3', 1), 'rank', 1)))$$,
  'the result of a restored event is accepted');
select admin_cancel_event('cancel2302-e3', 'no_finisher');
select admin_cancel_event('cancel2302-e4', 'withdrawn');
reset role;
select is(private.competition_complete(pg_temp.id('1', 1)), true,
  'a competition is complete when the events left are cancelled');
select is(private.league_has_event_to_predict(pg_temp.id('4', 1)), false,
  'a cancelled final is not a final to predict');
select throws_ok($$update events set cancelled_at = null where slug = 'cancel2302-e3'$$, '23514', null,
  'a reason without a cancellation is refused');
select throws_ok($$update events set cancel_reason = 'other' where slug = 'cancel2302-e3'$$, '23514',
  null, 'another reason without its text is refused');

-- Manager › Points: a cancellation after the last computation asks for a new one.
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            computed_at)
values (pg_temp.id('5', 1), pg_temp.id('1', 1), pg_temp.id('0', 1), true, 0, 0, 0,
        now() - interval '1 hour');
set local role authenticated;
select pg_temp.as_user(9);
select is((select results_after from admin_manager_score_runs() where competition_slug = 'cancel2302'),
  3, 'the cancelled events count among the results sent after');
reset role;

select * from finish();
rollback;
