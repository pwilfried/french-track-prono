-- pgTAP: the mercato in open-ended rounds until the season starts, each participant closing their
-- own (#1166).
--   f1 « J'ai fini mon mercato »: refused with a team not compliant (FT053); once closed, the
--      participant bids no more (FT052), the round and the reminders no longer wait for them; the
--      last one to close theirs ends the mercato, and the reveal of its last round says so.
--   f2 automatic closes: a compliant participant who cannot recruit any more, then a
--      non-compliant one, completed at once for 0 credits; a third one goes on.
--   f3 the deadline: 1 hour before the first event of the season; the last round stops there and
--      the close completes every team.
-- Rolled back at the end.
begin;
select plan(32);

-- Only the athletes of this test are in the catalogue.
update athletes set manager_price = null where manager_price is not null;

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('e1166000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league(p_n int) returns uuid language sql immutable as $$
  select ('e1166000-0000-0000-0000-0000000000f' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('e1166000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
grant execute on function pg_temp.player(int), pg_temp.league(int), pg_temp.athlete(int)
  to authenticated;

insert into auth.users (id, email)
select pg_temp.player(n), 'own-' || n || '@example.test' from generate_series(1, 3) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Clôture ' || n, now() from generate_series(1, 3) n;
-- Devices and no quiet hours, for the reminders and the reveals.
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/own-' || n, pg_temp.player(n), 'key', 'auth'
from generate_series(1, 3) n;
insert into reminder_settings (user_id, quiet_from, quiet_to)
select pg_temp.player(n), 0, 0 from generate_series(1, 3) n;

-- Sprinters: 1 F 10, 2 M 20, 3 F 30, 4 M 10, 5 F 10, 6 M 10.
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.athlete(a.n), 'own-athlete-' || a.n, 'Clôture Athlète ' || a.n, 'FRA', a.sex, a.price
from (values (1, 'F', 10), (2, 'M', 20), (3, 'F', 30), (4, 'M', 10), (5, 'F', 10), (6, 'M', 10))
  a(n, sex, price);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), '100 m', true from generate_series(1, 6) n;

-- f3 has one competition, its first event in 60 hours.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('e1166000-0000-0000-0000-0000000000c1', 'own-deadline', 'Coupe Limite',
   current_date + 3, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('e1166000-0000-0000-0000-0000000000c1', 'own-deadline-100m', '100 m', 'F',
   now() + interval '60 hours', now() + interval '60 hours');

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at) values
  (pg_temp.league(1), 'Chacun son mercato', pg_temp.player(1),
   '{"budget": 40, "minTeamSize": 1,
     "quotas": [{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 5}],
     "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24}}', '{}',
   now() - interval '1 hour'),
  (pg_temp.league(2), 'Clôtures automatiques', pg_temp.player(1),
   '{"budget": 40, "minTeamSize": 2,
     "quotas": [{"family": "sprint", "min": 0, "minPerSex": 1, "maxPerSex": 5}],
     "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24}}', '{}', null),
  (pg_temp.league(3), 'Date limite', pg_temp.player(1),
   '{"budget": 40, "minTeamSize": 1,
     "quotas": [{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 5}],
     "rounds": {"firstHours": 24, "longRounds": 1, "nextHours": 24}}',
   '{e1166000-0000-0000-0000-0000000000c1}', null);
insert into manager_members (league_id, user_id)
select pg_temp.league(l), pg_temp.player(n)
from (values (1, 1), (1, 2), (2, 1), (2, 2), (2, 3), (3, 1), (3, 2)) m(l, n);

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.player(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;
create function pg_temp.bid(p_league int, p_n int, p_athlete int, p_amount int) returns void
language sql as $$
  select pg_temp.as_player(p_n);
  select place_manager_bid(pg_temp.league(p_league), pg_temp.athlete(p_athlete), p_amount);
$$;
grant execute on function pg_temp.bid(int, int, int, int) to authenticated;
create function pg_temp.close_mine(p_league int, p_n int) returns void language sql as $$
  select pg_temp.as_player(p_n);
  select close_my_manager_mercato(pg_temp.league(p_league));
$$;
grant execute on function pg_temp.close_mine(int, int) to authenticated;
create function pg_temp.finish(p_league int, p_n int) returns void language sql as $$
  select pg_temp.as_player(p_n);
  select finish_manager_round(pg_temp.league(p_league));
$$;
grant execute on function pg_temp.finish(int, int) to authenticated;
create function pg_temp.progress(p_league int, p_n int)
returns table (round int, finished int, closed int, members int, mercato_done boolean)
language sql as $$
  select pg_temp.as_player(p_n);
  select p.round, p.finished, p.closed, p.members, p.mercato_done
  from manager_round_progress(pg_temp.league(p_league)) p;
$$;
grant execute on function pg_temp.progress(int, int) to authenticated;
create function pg_temp.done(p_league int, p_n int) returns boolean language sql as $$
  select mercato_done_at is not null from manager_members
  where league_id = pg_temp.league(p_league) and user_id = pg_temp.player(p_n)
$$;
create function pg_temp.closed(p_league int) returns boolean language sql as $$
  select mercato_closed_at is not null from manager_leagues where id = pg_temp.league(p_league)
$$;
create function pg_temp.rounds(p_league int) returns int language sql as $$
  select count(*)::int from manager_rounds where league_id = pg_temp.league(p_league)
$$;
create function pg_temp.opened_hours_ago(p_league int, p_hours int) returns void language sql as $$
  update manager_leagues set mercato_opened_at = now() - make_interval(hours => p_hours)
  where id = pg_temp.league(p_league);
$$;

-- f1 ------------------------------------------------------------------------------------------
set local role authenticated;
select throws_ok($$select pg_temp.close_mine(1, 1)$$, 'FT053', null,
  'a participant whose team is not compliant cannot close their mercato');
select pg_temp.bid(1, 1, 1, 10);
select pg_temp.bid(1, 2, 2, 20);
reset role;
select pg_temp.opened_hours_ago(1, 49);
select is(private.close_manager_rounds(), 1, 'the job closes round 1');
set local role authenticated;

select lives_ok($$select pg_temp.close_mine(1, 1)$$,
  'one, whose team is compliant, closes their own mercato');
reset role;
select ok(pg_temp.done(1, 1) and not pg_temp.done(1, 2) and not pg_temp.closed(1),
  'their mercato is closed, not the mercato of the league');
set local role authenticated;
select throws_ok($$select pg_temp.bid(1, 1, 4, 10)$$, 'FT052', null,
  'once their mercato is closed, they bid no more');
select throws_ok($$select pg_temp.finish(1, 1)$$, 'FT052', null, 'nor finish a round');
select throws_ok($$select pg_temp.close_mine(1, 1)$$, 'FT052', null, 'nor close it twice');
select is((select row(p.round, p.finished, p.closed, p.members, p.mercato_done)::text
           from pg_temp.progress(1, 2) p),
  '(2,0,1,2,f)', 'the others see who closed their mercato apart from who finished the round');
select is((select p.mercato_done from pg_temp.progress(1, 1) p), true,
  'the participant sees their mercato closed');

-- Round 2 ends within 2 hours: the reminder goes to two only.
reset role;
select pg_temp.opened_hours_ago(1, 71);
select is((select array_agg(d.user_id) from private.reminder_due() d
           where d.kind = 'mercato_round'
             and d.payload ->> 'league_id' = pg_temp.league(1)::text),
  array[pg_temp.player(2)], 'no end-of-round reminder to a participant who closed their mercato');
select pg_temp.opened_hours_ago(1, 49);
set local role authenticated;

select pg_temp.bid(1, 2, 4, 10);
select lives_ok($$select pg_temp.finish(1, 2)$$, 'two finishes round 2');
reset role;
select is(pg_temp.rounds(1), 2, 'round 2 closes at once: it no longer waits for one');
select is((select user_id from manager_awards
           where league_id = pg_temp.league(1) and athlete_id = pg_temp.athlete(4)),
  pg_temp.player(2), 'the bids of the round are resolved');
set local role authenticated;
select lives_ok($$select pg_temp.close_mine(1, 2)$$, 'two closes their mercato, the last one');
reset role;
select is((select mercato_closed_at from manager_leagues where id = pg_temp.league(1)), now(),
  'the mercato ends once every participant has closed theirs');
select is(pg_temp.rounds(1), 3, 'its last round closes now, even without a bid');
select is((select d.payload ->> 'last' from private.reminder_due() d
           where d.kind = 'mercato_reveal' and d.user_id = pg_temp.player(2)
             and d.ref = pg_temp.league(1) || ':3'),
  'true', 'the reveal of that round announces the end of the mercato');

-- f2 ------------------------------------------------------------------------------------------
-- One spends everything on a compliant team; two spends everything on a woman and needs a man;
-- three bids nothing.
update manager_leagues set mercato_opened_at = now() - interval '1 hour'
where id = pg_temp.league(2);
set local role authenticated;
select pg_temp.bid(2, 1, 5, 30);
select pg_temp.bid(2, 1, 6, 10);
select pg_temp.bid(2, 2, 3, 40);
reset role;
select pg_temp.opened_hours_ago(2, 49);
select is(private.close_manager_rounds(), 1, 'the job closes round 1 of f2');
select ok(pg_temp.done(2, 1), 'the mercato of a compliant participant who cannot recruit any more closes by itself');
select is((select count(*)::int from manager_awards
           where league_id = pg_temp.league(2) and user_id = pg_temp.player(1)),
  2, 'without the complement');
select ok(pg_temp.done(2, 2), 'so does the mercato of a non-compliant one');
select is((select a.gender::text || ':' || w.amount || ':' || w.round
           from manager_awards w join athletes a on a.id = w.athlete_id
           where w.league_id = pg_temp.league(2) and w.user_id = pg_temp.player(2)
             and w.athlete_id <> pg_temp.athlete(3)),
  'M:0:1', 'who is given the man they miss at once, for 0 credits, in the round just closed');
select ok(private.manager_team_compliant(pg_temp.league(2), pg_temp.player(2)),
  'their team is compliant');
select ok(not pg_temp.done(2, 3) and not pg_temp.closed(2),
  'a participant who can still recruit goes on, and the mercato with them');
select is((select o.round from private.manager_open_round(pg_temp.league(2)) o), 2,
  'round 2 opens for them');

-- f3 ------------------------------------------------------------------------------------------
update manager_leagues set mercato_opened_at = now() - interval '60 hours'
where id = pg_temp.league(3);
select is(private.manager_mercato_deadline(pg_temp.league(3)), now() + interval '59 hours',
  'the deadline is 1 hour before the first event of the season');
-- Rounds 1 to 4 are over; round 5 would end in 60 hours.
insert into manager_rounds (league_id, round, ends_at)
select pg_temp.league(3), n, now() - interval '60 hours' + make_interval(hours => 24 * n)
from generate_series(1, 4) n;
select is((select row(o.round, o.ends_at)::text
           from private.manager_open_round(pg_temp.league(3)) o),
  row(5, now() + interval '59 hours')::text,
  'the rounds have no limit, and the last one stops at the deadline');
set local role authenticated;
select pg_temp.bid(3, 1, 1, 10);
reset role;
-- The first event moves to 30 minutes from now: the deadline is past.
update events set starts_at = now() + interval '30 minutes', lock_at = now() + interval '30 minutes'
where slug = 'own-deadline-100m';
set local role authenticated;
select throws_ok($$select pg_temp.bid(3, 2, 2, 20)$$, 'FT020', null,
  'no bid once the deadline is reached');
reset role;
select is(private.close_manager_rounds(), 1, 'the job closes the last round at the deadline');
select ok(pg_temp.closed(3), 'the mercato ends at the deadline, participants still in it or not');
select is((select ends_at from manager_rounds where league_id = pg_temp.league(3) and round = 5),
  now() - interval '30 minutes', 'its last round ended at the deadline');
select is((select count(*)::int from manager_awards
           where league_id = pg_temp.league(3) and user_id = pg_temp.player(2)),
  1, 'the close completes every team');

select * from finish();
rollback;
