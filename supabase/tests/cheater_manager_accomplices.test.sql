-- pgTAP: issue #2366 (v0.78 attack tests): an accomplice in a Manager mercato, by direct calls. They
-- can take an athlete away from a rival, but not make the rival pay more than their own bid, not
-- give an athlete or credits to the cheater, and not hand them their team. The attack that works has
-- its own issue; its case is not here. Results: docs/securite/carte-des-attaques.md.
--   Players: 1 the cheater, creator of the league; 2 the accomplice; 3 and 4 the rivals.
--   Eight sprinters at 10 credits; budget 100.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(13);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('c2366100-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('c2366100-0000-0000-00aa-00000000000' || n)::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2366100-0000-0000-00cc-00000000000' || n)::uuid
$$;
create function pg_temp.league() returns uuid language sql stable security definer as $$
  select id from public.manager_leagues where name = 'Complices Mercato'
$$;
-- The error code of a call sent by player n, « ok » without one.
create function pg_temp.sent(n int, p_call text) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true);
  execute 'select ' || p_call;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function pg_temp.bid(n int, p_athlete int, p_amount int) returns text language sql as $$
  select pg_temp.sent(n, format('place_manager_bid(%L, %L, %s)', pg_temp.league(),
                                pg_temp.a(p_athlete), p_amount))
$$;
-- Every participant finishes the round: it closes at once.
create function pg_temp.close_round() returns text language sql as $$
  select string_agg(pg_temp.sent(n, format('finish_manager_round(%L)', pg_temp.league())), ' ')
  from generate_series(1, 4) n
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.c(int), pg_temp.league(),
  pg_temp.sent(int, text), pg_temp.bid(int, int, int), pg_temp.close_round() to authenticated;
-- What the league holds, « player:athlete:credits », then what each one has left to spend.
create function pg_temp.won() returns text language sql as $$
  select string_agg(right(user_id::text, 1) || ':' || right(athlete_id::text, 1) || ':' || amount,
                    ' ' order by user_id, athlete_id)
  from manager_awards where league_id = pg_temp.league()
$$;
create function pg_temp.credits() returns text language sql as $$
  select string_agg(right(user_id::text, 1) || ':' || 100 - private.manager_spent(league_id, user_id),
                    ' ' order by user_id)
  from manager_members where league_id = pg_temp.league()
$$;

insert into auth.users (id, email)
select pg_temp.p(n), 'complice-mercato-' || n || '@example.test' from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.p(n), 'Complice Mercato ' || n, now() from generate_series(1, 4) n;
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.a(n), 'complice-mercato-' || n, 'Complice Sprint ' || chr(64 + n), 'FRA', 'F', 10
from generate_series(1, 8) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.a(n), '100 m', true from generate_series(1, 8) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'complice-mercato-' || n, 'Complice Meeting ' || n, d, d
from generate_series(1, 3) n,
  lateral (select (now() at time zone 'Europe/Paris')::date + 20 * n as d) x;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.c(n), 'complice-mercato-' || n, '100 m', 'F', now() + n * interval '20 days',
       now() + n * interval '20 days'
from generate_series(1, 3) n;
insert into manager_competitions (competition_id) select pg_temp.c(n) from generate_series(1, 3) n;

set local role authenticated;
do $$ begin
  perform pg_temp.sent(1, format('create_manager_league(''Complices Mercato'', false, %L, 4)',
                                 array[pg_temp.c(1), pg_temp.c(2), pg_temp.c(3)]));
end $$;
reset role;
update manager_leagues
set rules = '{"budget": 100, "minTeamSize": 2, "tablesDivisor": 10, "bonuses": {},
  "lineup": {"max": 2, "bench": 0, "perFamily": 2, "families": 3},
  "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24},
  "quotas": [{"family": "sprint", "min": 2, "minPerSex": 0, "maxPerSex": 5}]}'
where id = pg_temp.league();
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.p(n) from generate_series(2, 4) n;
set local role authenticated;
do $$ begin perform pg_temp.sent(1, format('launch_manager_mercato(%L)', pg_temp.league())); end $$;

-- 1. The accomplice bids against the rivals -------------------------------------------------------
select is(array[pg_temp.bid(3, 1, 40), pg_temp.bid(3, 2, 30), pg_temp.bid(4, 3, 20)],
  array['ok', 'ok', 'ok'], 'the rivals bid');
select is(array[pg_temp.bid(2, 1, 39), pg_temp.bid(2, 2, 31), pg_temp.bid(2, 4, 10)],
  array['ok', 'ok', 'ok'], 'the accomplice bids just under one, just over the other, and takes a third');
select is(pg_temp.bid(2, 5, 9), 'FT017', 'not under the price, even for a friend');
select is(pg_temp.close_round(), 'ok ok ok ok', 'the round closes');
reset role;
select is(pg_temp.won(), '2:2:31 2:4:10 3:1:40 4:3:20', 'each athlete goes to the best bid');
select is(pg_temp.credits(), '1:100 2:59 3:60 4:80',
  'a rival pays their own winning bid, never more, and nothing for the athlete lost');

-- 2. Nothing goes from the accomplice to the cheater ----------------------------------------------
set local role authenticated;
select is(pg_temp.bid(1, 2, 100), 'FT019', 'the cheater does not buy the athlete of the accomplice');
select is(pg_temp.sent(2, format('withdraw_manager_bid(%L, %L)', pg_temp.league(), pg_temp.a(2))),
  'ok', 'the accomplice tries to give the athlete back');
select is(array[pg_temp.sent(2, format('leave_manager_league(%L)', pg_temp.league())),
                pg_temp.sent(2, format('invite_manager_replacement(%L, %L, ''Complice Mercato 1'')',
                                       pg_temp.league(), pg_temp.p(2)))],
  array['FT015', 'FT080'], 'nor do they leave, nor hand their team to the cheater');
select is(array[pg_temp.bid(1, 5, 101), pg_temp.bid(1, 5, 100)], array['FT018', 'ok'],
  'the credits the accomplice does not spend are of no use to the cheater');
select is(pg_temp.sent(1, format('invite_manager_replacement(%L, %L, ''Complice Mercato 2'')',
                                 pg_temp.league(), pg_temp.p(3))), 'FT085',
  'the creator does not replace a rival who plays');
reset role;
select is(pg_temp.won(), '2:2:31 2:4:10 3:1:40 4:3:20', 'no athlete has moved');
select is(pg_temp.credits(), '1:100 2:59 3:60 4:80', 'nor any credit');

select * from finish();
rollback;
