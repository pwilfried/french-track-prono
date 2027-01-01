-- pgTAP (#3050): a pick whose athlete left the final is a hole in the podium, told to its player
-- only, in the app and once by push, while predictions are open. Rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email)
select ('e3050000-0000-0000-0000-00000000000' || n)::uuid, 'trou' || n || '@example.test'
from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('e3050000-0000-0000-0000-00000000000' || n)::uuid, 'Trou ' || n, now()
from generate_series(1, 4) n;
update profiles set is_admin = true where id = 'e3050000-0000-0000-0000-000000000004';
insert into push_subscriptions (user_id, endpoint, p256dh, auth)
select ('e3050000-0000-0000-0000-00000000000' || n)::uuid, 'https://push.example.test/3050-' || n,
       'key', 'auth'
from generate_series(1, 3) n;

insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
values ('trou-3050', 'Meeting Trou', current_date + 2, current_date + 3, true);
insert into athletes (slug, name, country_code, gender)
select 'trou-3050-' || n, 'Trou ' || n, 'FRA', 'F' from generate_series(1, 6) n;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'trou-3050-' || x.slug, x.discipline, 'F', now() + interval '2 days', now() + interval '1 day'
from competitions c, (values ('a', '100 m'), ('b', '200 m')) as x(slug, discipline)
where c.slug = 'trou-3050';

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('e3050000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.a(p_n int) returns uuid language sql stable security definer as $$
  select id from public.athletes where slug = 'trou-3050-' || p_n
$$;
create function pg_temp.ev(p_s text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'trou-3050-' || p_s
$$;
create function pg_temp.as_user(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', pg_temp.p(p_n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.list(p_ns int[]) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n), 'season_best', ''))
  from unnest(p_ns) n
$$;
create function pg_temp.odds(p_ns int[]) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n), 'odds', 2))
         || '[{"athlete_id":null,"odds":9}]'::jsonb
  from unnest(p_ns) n
$$;
-- « Trou 1 withdrawn »: my gaps on an event.
create function pg_temp.gaps(p_s text) returns text[] language sql stable as $$
  select array_agg(name || ' ' || reason order by name) from public.my_podium_gaps()
  where event_id = pg_temp.ev(p_s)
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.ev(text), pg_temp.as_user(int),
  pg_temp.list(int[]), pg_temp.odds(int[]), pg_temp.gaps(text) to authenticated;

set local role authenticated;
select pg_temp.as_user(4);
select set_start_list(pg_temp.ev(s), pg_temp.list('{1,2,3,4,5}')) from unnest(array['a', 'b']) s;
select admin_set_event_odds(pg_temp.ev(s), pg_temp.odds('{1,2,3,4,5}')) from unnest(array['a', 'b']) s;
select pg_temp.as_user(1);
insert into predictions (user_id, event_id, p1, p2, p3)
values (pg_temp.p(1), pg_temp.ev('a'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3)),
       (pg_temp.p(1), pg_temp.ev('b'), pg_temp.a(1), pg_temp.a(2), null);
select pg_temp.as_user(2);
insert into predictions (user_id, event_id, p1, p2, p3)
values (pg_temp.p(2), pg_temp.ev('a'), pg_temp.a(3), pg_temp.a(2), pg_temp.a(1));
select pg_temp.as_user(3);
insert into predictions (user_id, event_id, p1, p2, p3)
values (pg_temp.p(3), pg_temp.ev('a'), pg_temp.a(2), pg_temp.a(3), pg_temp.a(4));

select pg_temp.as_user(1);
select is_empty('select * from my_podium_gaps()', 'a full podium has no gap, « autre athlète » included');

-- Taken out of the odds, still on the start list.
select pg_temp.as_user(4);
select admin_set_event_odds(pg_temp.ev('a'), pg_temp.odds('{2,3,4,5}'));
select pg_temp.as_user(1);
select is(pg_temp.gaps('a'), array['Trou 1 withdrawn'], 'an athlete out of the odds is a gap');
select is((select athlete_id from my_podium_gaps()), pg_temp.a(1), 'it names the athlete');
select pg_temp.as_user(3);
select is_empty('select * from my_podium_gaps()', 'a player reads no gap of another player');
reset role;
set local role anon;
select throws_ok('select * from my_podium_gaps()', '42501', null, 'a visitor reads no gap');
reset role;
set local role authenticated;
select throws_ok('select * from private.podium_gaps', '42501', null, 'a player reads no gap directly');
select throws_ok('select * from private.podium_gap_due()', '42501', null,
  'a player does not read the push due');
reset role;

-- The push.
create function pg_temp.due() returns table (n int, payload jsonb) language sql as $$
  select right(user_id::text, 1)::int, payload from private.podium_gap_due()
  where user_id in (pg_temp.p(1), pg_temp.p(2), pg_temp.p(3)) order by 1
$$;
select is((select array_agg(n) from pg_temp.due()), '{1,2}'::int[],
  'the players who picked the athlete are told, nobody else');
select is((select payload -> 'athletes' from pg_temp.due() where n = 1),
  '[{"name": "Trou 1", "reason": "withdrawn"}]'::jsonb, 'the push names the athlete and why');
select is((select payload -> 'event' ->> 'slug' from pg_temp.due() where n = 1), 'trou-3050-a',
  'and the final');
select is((select count(*)::int from private.push_judged()
           where kind = 'podium_gap' and user_id = pg_temp.p(1) and kept), 1,
  'the sending reads it');
insert into reminder_settings (user_id, forgotten) values (pg_temp.p(2), false);
select is((select array_agg(n) from pg_temp.due()), '{1}'::int[],
  'a player who switched « Pronos oubliés » off is not told');
update reminder_settings set forgotten = true where user_id = pg_temp.p(2);
insert into player_sanctions (user_id, kind, reason, ends_at)
values (pg_temp.p(2), 'suspension', 'test', now() + interval '7 days');
select is((select array_agg(n) from pg_temp.due()), '{1}'::int[], 'nor a suspended player');
delete from player_sanctions where user_id = pg_temp.p(2);
savepoint cap;
insert into reminder_log (user_id, kind, evening, ref)
select pg_temp.p(1), 'trophy', current_date, 'x' || n from generate_series(1, 3) n;
select is((select kept from private.push_judged()
           where kind = 'podium_gap' and user_id = pg_temp.p(1)), false,
  'it counts in the limit of 3 a day');
rollback to cap;

select private.reminder_mark_sent(jsonb_build_array(jsonb_build_object(
  'user_id', pg_temp.p(1), 'kind', 'podium_gap', 'evening', current_date, 'ref', pg_temp.ev('a'))));
-- Another athlete of the same podium leaves, by the start list this time.
set local role authenticated;
select pg_temp.as_user(4);
select set_start_list(pg_temp.ev('a'), pg_temp.list('{1,3,4,5}'), array[pg_temp.a(2)]);
select pg_temp.as_user(1);
select is(pg_temp.gaps('a'), array['Trou 1 withdrawn', 'Trou 2 withdrawn'],
  'an athlete off the start list is a gap too');
reset role;
select is((select array_agg(n) from pg_temp.due()), '{2,3}'::int[],
  'one push per player and final, whoever leaves later');

-- Replaced: nothing left to say.
set local role authenticated;
select pg_temp.as_user(1);
update predictions set p1 = pg_temp.a(4), p2 = pg_temp.a(5)
where user_id = pg_temp.p(1) and event_id = pg_temp.ev('a');
select is_empty('select * from my_podium_gaps()', 'a podium completed has no gap');

-- Back in the final: no gap, no push.
select pg_temp.as_user(4);
select set_start_list(pg_temp.ev('a'), pg_temp.list('{1,2,3,4,5}'));
select admin_set_event_odds(pg_temp.ev('a'), pg_temp.odds('{1,2,3,4,5}'));
reset role;
select is_empty('select * from pg_temp.due()', 'an athlete put back leaves no gap');

-- After the rounds: who beat a finalist had qualified.
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round, parent_id, status)
select competition_id, 'trou-3050-semi', '100 m', 'F', now() - interval '1 hour', now() - interval '1 hour',
       'semi', id, 'finished'
from events where id = pg_temp.ev('a');
insert into entries (event_id, athlete_id)
select pg_temp.ev('semi'), pg_temp.a(n) from generate_series(1, 6) n;
insert into results (event_id, athlete_id, rank)
select pg_temp.ev('semi'), pg_temp.a(x.n), x.rank
from (values (1, 1), (3, 2), (4, 3), (5, 4), (2, 5)) as x(n, rank);
set local role authenticated;
select pg_temp.as_user(4);
select admin_set_event_odds(pg_temp.ev('a'), pg_temp.odds('{3,4,5}'));
select pg_temp.as_user(2);
select is(pg_temp.gaps('a'), array['Trou 1 withdrawn', 'Trou 2 not_qualified'],
  'the winner of the semi-final withdrew, its last did not qualify');

-- The rounds wait for a result again: the podium cannot change, so no push.
reset role;
select is((select array_agg(n) from pg_temp.due()), '{2,3}'::int[], 'told while the final is open');
update events set status = 'upcoming' where id = pg_temp.ev('semi');
select is_empty('select * from pg_temp.due()', 'no push while the final takes no podium');
update events set status = 'finished' where id = pg_temp.ev('semi');

-- Odds removed altogether: to be set again, nobody left.
savepoint no_odds;
delete from event_odds where event_id = pg_temp.ev('a');
select is_empty('select * from pg_temp.due()', 'odds to set again are no gap');
rollback to no_odds;

-- Cancelled, then locked.
savepoint cancelled;
update events set cancelled_at = now(), cancel_reason = 'weather', status = 'finished'
where id = pg_temp.ev('a');
select is_empty('select * from pg_temp.due()', 'no push for a cancelled final');
rollback to cancelled;
update events set lock_at = now() - interval '1 minute' where id = pg_temp.ev('a');
select is_empty('select * from pg_temp.due()', 'no push once locked');
set local role authenticated;
select pg_temp.as_user(2);
select is_empty('select * from my_podium_gaps()', 'nor anything to replace in the app');

select * from finish();
rollback;
