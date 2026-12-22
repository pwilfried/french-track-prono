-- pgTAP: the chambrage only reads the leagues of the players to notify (#2123), and still ranks
-- them on all their members.
--   One competition: an old final (three days ago) gives the points before the evening; tonight,
--   one final, won by athlete 1.
--   League « Cible Une » (players 1 to 4): only 1 and 4 have a device, and 4 already had the
--   chambrage of the evening.
--                before  tonight  after   winner
--              1:   10       0      10    missed
--              2:    8      12      20    found
--              3:    5       3       8    found
--              4:    0       0       0    -
--   So 1 is overtaken by 2: 2nd of 4, counted with the members without a device.
--   League « Cible Deux » (players 5 to 7): 6 passes 5, but nobody is to notify (5 turned
--   « Chambrage » off, 6 is in their quiet hours, 7 has no device): nothing.
-- Rolled back at the end.
begin;
select plan(4);

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('c2123000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('c2123000-0000-0000-0000-0000000000a' || p_n)::uuid
$$;
create function pg_temp.event(p_n int) returns uuid language sql immutable as $$
  select ('c2123000-0000-0000-0000-0000000000e' || p_n)::uuid
$$;
create function pg_temp.league(p_n int) returns uuid language sql immutable as $$
  select ('c2123000-0000-0000-0000-0000000000f' || p_n)::uuid
$$;

insert into auth.users (id, email)
select pg_temp.player(n), 'cible-' || n || '@example.test' from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.player(n), 'Cible ' || n, now() from generate_series(1, 7) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/cible-' || n, pg_temp.player(n), 'key', 'auth'
from unnest(array[1, 4, 5, 6]) n;
-- No quiet hours (0 to 0), but for player 6; « Chambrage » off for player 5.
insert into reminder_settings (user_id, quiet_from, quiet_to, trash_talk)
select pg_temp.player(n), 0, 0, n <> 5 from generate_series(1, 7) n where n <> 6;
insert into reminder_settings (user_id, quiet_from, quiet_to) values
  (pg_temp.player(6), extract(hour from now() at time zone 'Europe/Paris')::int,
   (extract(hour from now() at time zone 'Europe/Paris')::int + 2) % 24);

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'cible-athlete-' || n, 'Cible Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c2123000-0000-0000-0000-0000000000c1', 'cible-meeting', 'Cible Meeting',
   current_date - 3, current_date + 1);
-- Open to predictions first: they are moved to their real time once the podiums are in.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  (pg_temp.event(0), 'c2123000-0000-0000-0000-0000000000c1', 'cible-old', '200 m', 'F',
   now() + interval '1 day', now() + interval '1 day'),
  (pg_temp.event(1), 'c2123000-0000-0000-0000-0000000000c1', 'cible-100m-f', '100 m', 'F',
   now() + interval '1 day', now() + interval '1 day');
insert into entries (event_id, athlete_id)
select pg_temp.event(e), pg_temp.athlete(a) from generate_series(0, 1) e, generate_series(1, 3) a;

-- The winner each player picks (athlete 1 wins both finals).
insert into predictions (user_id, event_id, p1, p2, p3)
select pg_temp.player(p.n), pg_temp.event(p.e), pg_temp.athlete(p.first),
  pg_temp.athlete(3), pg_temp.athlete(case when p.first = 2 then 1 else 2 end)
from (values (1, 0, 1), (2, 0, 1), (3, 0, 1), (5, 0, 1), (6, 0, 1),
             (1, 1, 2), (2, 1, 1), (3, 1, 1), (5, 1, 2), (6, 1, 1)) p(n, e, first);

insert into leagues (id, name, owner_id) values
  (pg_temp.league(1), 'Cible Une', pg_temp.player(1)),
  (pg_temp.league(2), 'Cible Deux', pg_temp.player(5));
insert into league_competitions (league_id, competition_id)
select pg_temp.league(l), 'c2123000-0000-0000-0000-0000000000c1' from generate_series(1, 2) l;
insert into league_members (league_id, user_id, joined_at)
select pg_temp.league(m.l), pg_temp.player(m.n), now() - interval '10 days'
from (values (1, 1), (1, 2), (1, 3), (1, 4), (2, 5), (2, 6), (2, 7)) m(l, n)
on conflict (league_id, user_id) do update set joined_at = excluded.joined_at;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.league(x.l), pg_temp.player(x.n), pg_temp.event(x.e)
from (values (1, 1, 0), (1, 2, 0), (1, 3, 0), (1, 1, 1), (1, 2, 1), (1, 3, 1),
             (2, 5, 0), (2, 6, 0), (2, 5, 1), (2, 6, 1)) x(l, n, e);

-- The results, then the real times: the old final three days ago, tonight's two hours ago.
insert into results (event_id, athlete_id, rank) values
  (pg_temp.event(0), pg_temp.athlete(1), 1),
  (pg_temp.event(1), pg_temp.athlete(1), 1);
update events set starts_at = now() - interval '3 days', lock_at = now() - interval '3 days',
  status = 'finished'
where id = pg_temp.event(0);
update events set starts_at = now() - interval '2 hours', lock_at = now() - interval '2 hours',
  status = 'finished'
where id = pg_temp.event(1);

-- The points, computed a minute ago.
insert into score_events (user_id, competition_id, event_id, source, points, reason, created_at)
select pg_temp.player(s.n), 'c2123000-0000-0000-0000-0000000000c1', pg_temp.event(s.e),
  'prediction', s.points, 'test', now() - interval '1 minute'
from (values (1, 0, 10), (2, 0, 8), (3, 0, 5), (5, 0, 10), (6, 0, 8),
             (1, 1, 0), (2, 1, 12), (3, 1, 3), (5, 1, 0), (6, 1, 12)) s(n, e, points);

-- Player 4 already had the chambrage of the evening.
insert into reminder_log (user_id, kind, evening)
values (pg_temp.player(4), 'trash_talk', ((now() - interval '2 hours') at time zone 'Europe/Paris')::date);

create temp view due as
  select d.user_id, d.payload from private.trash_talk_due() d
  where d.user_id::text like 'c2123000-%';

select results_eq(
  $$ select user_id, payload ->> 'trigger', payload ->> 'league_name', payload ->> 'other',
            payload ->> 'rank', payload ->> 'players'
     from due order by user_id $$,
  $$ values (pg_temp.player(1), 'overtaken', 'Cible Une', 'Cible 2', '2', '4') $$,
  'the only player to notify of a league keeps their rank and rival among all its members');
select is((select count(*)::int from due where payload ->> 'league_name' = 'Cible Deux'), 0,
  'nothing from a league without any player to notify');

-- Player 1 in their quiet hours too: nobody left to notify in « Cible Une » either.
update reminder_settings set quiet_from = extract(hour from now() at time zone 'Europe/Paris')::int,
  quiet_to = (extract(hour from now() at time zone 'Europe/Paris')::int + 2) % 24
where user_id = pg_temp.player(1);
select is((select count(*)::int from due), 0, 'nothing when nobody is to notify');

-- The app still cannot run it.
set local role authenticated;
select throws_ok($$select * from private.trash_talk_due()$$, '42501', null,
  'the app cannot read the chambrage due');
reset role;

select * from finish();
rollback;
