-- pgTAP: issue #2372 (final check of v0.77 and v0.78): attacks of the map chained together in a Manager
-- league of ten, by direct calls. A team handed to a second account then taken back, to play a card
-- or a « Transfert express » twice; an account deleted after the mercato; then the carry-over of ten
-- line-ups, and a result corrected after the departures. The chain that works has its own issue, and
-- its case is not here. Results: docs/securite/carte-des-attaques.md.
--   Players: 1 the cheater, creator; 2 to 10 the participants; 11 a second account of player 1;
--   12 the admin. Athletes 2n-1 and 2n are in the team of player n, 21 to 24 are free.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(25);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('c2372100-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('c2372100-0000-0000-00aa-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2372100-0000-0000-00cc-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'c2372100-0000-0000-00ff-000000000001'::uuid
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
-- Player n lines up these athletes on competition c.
create function pg_temp.sheet(n int, p_competition int, variadic p_athletes int[]) returns text
language sql as $$
  select pg_temp.sent(n, format('save_manager_lineup(%L, %L, %L)', pg_temp.league(),
    pg_temp.c(p_competition), jsonb_build_object('starters',
      (select jsonb_agg(jsonb_build_object('athlete', pg_temp.a(x))) from unnest(p_athletes) x),
      'bench', '[]'::jsonb)))
$$;
create function pg_temp.captain(n int, p_competition int, p_athlete int) returns text language sql as $$
  select pg_temp.sent(n, format('play_manager_joker(%L, %L, ''captain'', %L)', pg_temp.league(),
                                pg_temp.c(p_competition), pg_temp.a(p_athlete)))
$$;
create function pg_temp.transfer(n int, p_out int, p_in int) returns text language sql as $$
  select pg_temp.sent(n, format('sign_manager_express_transfer(%L, %L, %L)', pg_temp.league(),
                                pg_temp.a(p_out), pg_temp.a(p_in)))
$$;
-- Player n hands the team to another account, which takes it.
create function pg_temp.hand_over(n int, p_to int) returns text language sql as $$
  select pg_temp.sent(n, format('invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
                                pg_temp.p(n), 'Mercato Combine ' || p_to))
    || ' ' || pg_temp.sent(p_to, 'answer_manager_replacement(
         (select id from my_manager_replacement_invitations()), true)')
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.c(int), pg_temp.league(),
  pg_temp.sent(int, text), pg_temp.sheet(int, int, int[]), pg_temp.captain(int, int, int),
  pg_temp.transfer(int, int, int), pg_temp.hand_over(int, int) to authenticated;
-- The team and the cards of player n: « athletes / credits spent / cards played ».
create function pg_temp.place(n int) returns text language sql as $$
  select coalesce((select string_agg(right(athlete_id::text, 2)::int::text, ' ' order by athlete_id)
                   from manager_awards where league_id = pg_temp.league() and user_id = pg_temp.p(n)), '-')
    || ' / ' || private.manager_spent(pg_temp.league(), pg_temp.p(n))
    || ' / ' || (select count(*) from manager_joker_plays
                 where league_id = pg_temp.league() and user_id = pg_temp.p(n))
              + (select count(*) from manager_express_transfers
                 where league_id = pg_temp.league() and user_id = pg_temp.p(n))
$$;
-- What the nine others hold.
create function pg_temp.others() returns text language sql as $$
  select string_agg(pg_temp.place(n), ', ' order by n) from generate_series(2, 10) n
$$;

insert into auth.users (id, email)
select pg_temp.p(n), 'mercato-combine-' || n || '@example.test' from generate_series(1, 12) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Mercato Combine ' || n, now(), n = 12 from generate_series(1, 12) n;
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.a(n), 'mercato-combine-' || n, 'Combine Sprint ' || n, 'FRA', 'F', 10
from generate_series(1, 24) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.a(n), '100 m', true from generate_series(1, 24) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'mercato-combine-' || n, 'Combine Meeting ' || n, d, d
from generate_series(1, 9) n,
  lateral (select (now() at time zone 'Europe/Paris')::date + 5 * n as d) x;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.c(n), 'mercato-combine-' || n, '100 m', 'F', now() + n * interval '5 days',
       now() + n * interval '5 days'
from generate_series(1, 9) n;
insert into entries (event_id, athlete_id)
select e.id, pg_temp.a(n) from events e, generate_series(1, 24) n where e.slug like 'mercato-combine-%';
insert into competition_athletes (competition_id, athlete_id)
select pg_temp.c(c), pg_temp.a(n) from generate_series(1, 9) c, generate_series(1, 24) n
on conflict do nothing;
insert into manager_competitions (competition_id) select pg_temp.c(n) from generate_series(1, 9) n;
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Mercato Combine', pg_temp.p(1),
        '{"budget": 100, "minTeamSize": 2, "tablesDivisor": 10, "bonuses": {},
          "lineup": {"max": 2, "bench": 1, "perFamily": 2, "families": 3},
          "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24},
          "quotas": [{"family": "sprint", "min": 2, "minPerSex": 0, "maxPerSex": 5}]}',
        (select array_agg(pg_temp.c(n) order by n) from generate_series(1, 9) n),
        now() - interval '1 hour');
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.p(n) from generate_series(1, 10) n;
insert into manager_league_jokers (league_id, kind)
select pg_temp.league(), k from unnest(array['captain', 'express_transfer']) k on conflict do nothing;
insert into manager_rounds (league_id, round, ends_at) values (pg_temp.league(), 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
select pg_temp.league(), pg_temp.a(n), pg_temp.p((n + 1) / 2), 20, 1 from generate_series(1, 20) n;
update manager_leagues set mercato_closed_at = now() where id = pg_temp.league();

-- 1. A second account, to play the same cards twice -----------------------------------------------
create temp table before_cards as select pg_temp.others() as others;
set local role authenticated;
select is((select string_agg(distinct pg_temp.sheet(n, 1, 2 * n - 1, 2 * n), ' ')
           from generate_series(1, 10) n), 'ok', 'the ten participants line up');
select is(array[pg_temp.captain(1, 2, 1), pg_temp.transfer(1, 2, 21)], array['ok', 'ok'],
  'the cheater plays a captain and a « Transfert express »');
select is(pg_temp.hand_over(1, 11), 'ok ok', 'they hand their team to their second account');
reset role;
select is(array[pg_temp.place(1), pg_temp.place(11)], array['- / 0 / 0', '1 21 / 30 / 2'],
  'it takes the athletes, the credits spent and the cards already played');
set local role authenticated;
select is(array[pg_temp.captain(11, 3, 1), pg_temp.transfer(11, 21, 22)], array['FT045', 'FT045'],
  'and plays neither card again');
select is(array[pg_temp.captain(1, 3, 1), pg_temp.transfer(1, 21, 22), pg_temp.sheet(1, 2, 1, 21)],
  array['42501', '42501', '42501'], 'the account gone plays nothing any more');
select is(array[pg_temp.sent(1, format(x, pg_temp.p(11))), pg_temp.sent(1, format(x, pg_temp.p(2)))],
  array['42501', '42501'], 'nor looks for a player to take a place of the league')
from (select format('search_manager_replacement(%L, %%L, ''Mercato'')', pg_temp.league()) as x) q;
select is(pg_temp.hand_over(11, 1), 'ok ok', 'the team comes back to the first account');
select is(array[pg_temp.captain(1, 3, 1), pg_temp.transfer(1, 21, 22)], array['FT045', 'FT045'],
  'which has no fresh hand either');
reset role;
select is(pg_temp.place(1), '1 21 / 30 / 2', 'one team, one budget, one hand all along');
select is(pg_temp.others(), (select others from before_cards), 'nobody else has moved');
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.league()
             and pg_temp.p(1) in (home_id, away_id)), 18, 'and the cheater keeps their 18 duels');

-- 2. The first two matchdays lock: ten line-ups are carried over, once ----------------------------
update events set starts_at = now() - interval '3 hours', lock_at = now() - interval '3 hours'
where slug = 'mercato-combine-1';
update events set starts_at = now() - interval '1 hour', lock_at = now() - interval '1 hour'
where slug = 'mercato-combine-2';
select is(private.manager_carry_over_lineups(), 10, 'ten forgotten line-ups are carried over');
select is(private.manager_carry_over_lineups(), 0, 'once only');
select is((select count(*)::int from manager_lineups l, unnest(l.athlete_ids) x
           where l.league_id = pg_temp.league() and l.competition_id = pg_temp.c(2)
             and not exists (select 1 from manager_awards w
                             where w.league_id = l.league_id and w.user_id = l.user_id
                               and w.athlete_id = x)), 0,
  'nobody lines up an athlete of another team, nor the one let go');
set local role authenticated;
select is(pg_temp.sheet(3, 2, 5), 'FT023', 'a line-up sent too late does not replace the copy');

-- 3. A participant deletes their account between two results, then a result is corrected ----------
create function pg_temp.score(p_competition int, p_first int) returns text language sql as $$
  select pg_temp.sent(12, format('admin_set_manager_scores(%L, %L)', pg_temp.c(p_competition),
    (select jsonb_agg(jsonb_build_object('league_id', pg_temp.league(), 'user_id', pg_temp.p(n),
              'lined_up', true, 'total', case n when 1 then p_first else n end,
              'hungarian', case n when 1 then p_first else n end, 'bonus', 0))
     from generate_series(1, 10) n where n <> 4 or p_competition = 1)))
$$;
grant execute on function pg_temp.score(int, int) to authenticated;
reset role;
insert into results (event_id, athlete_id, rank)
select id, pg_temp.a(1), 1 from events where slug in ('mercato-combine-1', 'mercato-combine-2');
set local role authenticated;
select is(pg_temp.score(1, 100), 'ok', 'the first matchday is scored');
reset role;
create temp table first_day as
select user_id, total from manager_scores
where league_id = pg_temp.league() and competition_id = pg_temp.c(1);
select is((select count(*)::int from first_day), 10, 'ten scores');
select private.delete_account(pg_temp.p(4));
select is((select count(*)::int from manager_scores
           where league_id = pg_temp.league() and competition_id = pg_temp.c(1)), 10,
  'the matchday already played keeps its ten scores');
select is((select count(*)::int from manager_members where league_id = pg_temp.league()), 9,
  'nine participants are left');
set local role authenticated;
select is(pg_temp.score(2, 50), 'ok', 'the second matchday is scored without them');
select is(pg_temp.score(2, 10), 'ok', 'then corrected');
reset role;
select is((select total from manager_scores where league_id = pg_temp.league()
             and competition_id = pg_temp.c(2) and user_id = pg_temp.p(1)), 10,
  'the correction counts once');
select is((select count(*)::int from first_day d join manager_scores s using (user_id, total)
           where s.league_id = pg_temp.league() and s.competition_id = pg_temp.c(1)), 9,
  'the first matchday has not moved for who is still there');
select is((select count(*)::int from manager_fixtures where league_id = pg_temp.league()), 90,
  'and the schedule still has its 90 duels');

select * from finish();
rollback;
