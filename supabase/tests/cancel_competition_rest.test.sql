-- pgTAP: the rest of a competition cancelled at once (#2383). Players 1 and 2 of one league, 9 admin.
-- Events 1 (locked, predicted, a « Double » and an « Espion » on it), 2 (tomorrow, predicted by
-- player 1), 3 (scored), 4 (a heat), 5 (cancelled before), 6 (a sheet begun, no podium yet); event 7
-- is a final of another competition. Rolled back at the end.
begin;
select plan(27);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2383000-0000-0000-000' || p_kind || '-00000000000' || p_n)::uuid
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'rest2383-' || n || '@example.test' from unnest(array[1, 2, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Rest2383 ' || n, now(), n = 9 from unnest(array[1, 2, 9]) n;

insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', n), 'rest2383-c' || n, 'Rest 2383 ' || n, current_date, current_date + 2
from generate_series(1, 2) n;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', c), 'rest2383-e' || n, '100 m', 'F', round, at, at
from (values (1, 1, 'final', now() - interval '1 hour'),
             (2, 1, 'final', now() + interval '1 day'),
             (3, 1, 'final', now() - interval '2 hours'),
             (4, 1, 'series', now() - interval '3 hours'),
             (5, 1, 'final', now() - interval '1 hour'),
             (6, 1, 'final', now() - interval '1 hour'),
             (7, 2, 'final', now() - interval '1 hour')) as t(n, c, round, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.id('3', n), 'rest2383-' || n, 'Rest Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 7) e, generate_series(1, 3) a;

alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 1),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from (values (1, 1), (2, 1), (1, 2), (1, 3)) as t(u, e);
alter table predictions enable trigger trg_prediction_lock;

insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Rest 2383', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 2) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = pg_temp.id('4', 1);
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('4', 1), pg_temp.id('1', 1), now() - interval '2 days');
insert into league_joker_plays (league_id, user_id, event_id, kind, spy_trend) values
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('2', 1), 'double', null),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('2', 1), 'spy', '[]'),
  (pg_temp.id('4', 1), pg_temp.id('0', 1), pg_temp.id('2', 2), 'spy', '[]'),
  (pg_temp.id('4', 1), pg_temp.id('0', 2), pg_temp.id('2', 3), 'double', null);

insert into results (event_id, athlete_id, rank)
select pg_temp.id('2', 3), pg_temp.id('3', n), n from generate_series(1, 3) n;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
values (pg_temp.id('0', 1), pg_temp.id('1', 1), pg_temp.id('2', 3), 'prediction', 9, 'prediction');
insert into event_performances (event_id, athlete_id, status, mark)
values (pg_temp.id('2', 6), pg_temp.id('3', 1), 'ok', '11.20');

create function pg_temp.as_user(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
create function pg_temp.cancelled() returns text[] language sql security definer as $$
  select coalesce(array_agg(right(slug, 2) || ':' || cancel_reason order by slug), '{}')
  from events where slug like 'rest2383-e%' and cancelled_at is not null
$$;
grant execute on function pg_temp.id(text, int), pg_temp.as_user(int, text), pg_temp.cancelled()
  to authenticated, anon;

-- Rights --------------------------------------------------------------------------------------------
select is((select count(*)::int from pg_proc p
           where p.proname in ('admin_cancel_competition_rest', 'admin_competition_cancellation')
             and not has_function_privilege('anon', p.oid, 'execute')
             and has_function_privilege('authenticated', p.oid, 'execute')), 2,
  'a visitor calls neither function');
select is((select count(*)::int from pg_proc p
           where p.proname in ('event_has_result', 'finals_left')
             and not has_function_privilege('anon', p.oid, 'execute')
             and not has_function_privilege('authenticated', p.oid, 'execute')), 2,
  'nobody calls the helpers');
set local role anon;
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', 'weather')$$, '42501', null,
  'a visitor cannot cancel the rest');
reset role;
set local role authenticated;
select pg_temp.as_user(1);
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', 'weather')$$, '42501', null,
  'a player cannot cancel the rest');
select throws_ok($$select * from admin_competition_cancellation('rest2383-c1')$$, '42501', null,
  'a player does not read what it changes');
select pg_temp.as_user(9, 'aal1');
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', 'weather')$$, '42501', null,
  'an admin without the second factor cannot cancel the rest');
select throws_ok($$select * from admin_competition_cancellation('rest2383-c1')$$, '42501', null,
  '…nor read what it changes');

-- Refused, nothing written ----------------------------------------------------------------------------
select pg_temp.as_user(9);
select admin_cancel_event('rest2383-e5', 'withdrawn');
select results_eq($$select * from admin_competition_cancellation('rest2383-c1')$$, $$values (2, 3, 3)$$,
  'counted before: 2 finals, 3 jokers, 3 finals unchanged (scored, begun, cancelled), no heat');
select is_empty($$select * from admin_competition_cancellation('rest2383-none')$$,
  'nothing is counted for an unknown competition');
select throws_ok($$select admin_cancel_competition_rest('rest2383-none', 'weather')$$, 'FT004', null,
  'an unknown competition');
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', null)$$, '22023', null,
  'a reason is needed');
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', 'other', ' ')$$, '22023', null,
  'another reason is written');
reset role;
create function pg_temp.fail_on_last() returns trigger language plpgsql as $$
begin
  if new.slug = 'rest2383-e2' then raise exception 'stop' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger zz_fail_on_last before update on events
  for each row execute function pg_temp.fail_on_last();
set local role authenticated;
select throws_ok($$select admin_cancel_competition_rest('rest2383-c1', 'weather')$$, 'P0001', null,
  'one final that fails stops them all');
select is(pg_temp.cancelled(), array['e5:withdrawn'], '…and none of them is cancelled');
reset role;
drop trigger zz_fail_on_last on events;
set local role authenticated;

-- Cancelled -----------------------------------------------------------------------------------------
select is(admin_cancel_competition_rest('rest2383-c1', 'other', ' Orage de grêle '), 2,
  'the finals left are cancelled, and counted');
select is(pg_temp.cancelled(), array['e1:other', 'e2:other', 'e5:withdrawn'],
  'not the scored one, the begun one, the heat nor another competition; an older reason stays');
select is((select array_agg(distinct cancel_note) from events
           where slug in ('rest2383-e1', 'rest2383-e2')), array['Orage de grêle'],
  'one reason for them all');
select is((select points from score_events where event_id = pg_temp.id('2', 3)), 9,
  'the final already scored keeps its points');
select results_eq($$select event_id, reason, payload from admin_actions
                    where action = 'cancel_event' and reason <> 'withdrawn'
                      and event_id::text like 'c2383000-%' order by event_id$$,
  $$values (pg_temp.id('2', 1), 'Orage de grêle', '{"players": 2, "jokers": 2, "teams": 0}'::jsonb),
           (pg_temp.id('2', 2), 'Orage de grêle', '{"players": 1, "jokers": 1, "teams": 0}'::jsonb)$$,
  'the history has one line per final');
reset role;
select is((select count(*)::int from league_joker_plays
           where league_id = pg_temp.id('4', 1) and returned_at is not null), 3,
  'the jokers counted before are given back');
select is((select returned_at from league_joker_plays where event_id = pg_temp.id('2', 3)), null,
  'the joker of the scored final stays down');
set local role authenticated;
select results_eq($$select * from admin_competition_cancellation('rest2383-c1')$$, $$values (0, 0, 5)$$,
  'nothing is left to cancel');
select is(admin_cancel_competition_rest('rest2383-c1', 'weather'), 0, 'sent twice, it changes nothing');
select is((select cancel_reason from events where slug = 'rest2383-e1'), 'other',
  '…and the first reason stays');

-- One restored ----------------------------------------------------------------------------------------
select lives_ok($$select admin_restore_event('rest2383-e1')$$, 'each final is restored alone');
select is(pg_temp.cancelled(), array['e2:other', 'e5:withdrawn'], '…the others stay cancelled');
select results_eq($$select * from admin_competition_cancellation('rest2383-c1')$$, $$values (1, 2, 4)$$,
  'the final restored is one left again');
reset role;

select * from finish();
rollback;
