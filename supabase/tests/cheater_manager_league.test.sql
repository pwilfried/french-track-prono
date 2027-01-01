-- pgTAP: issue #2365 (v0.78 attack tests): a cheater in a private Manager league, from the first bid to
-- the end of the season, by direct calls. Amounts out of bounds, a price or the season changed during
-- the mercato, a participant replaced then another removed in the middle of it, then every call of
-- the mercato, the lineup and the cards sent too late. After each attack the credits and the athletes
-- of the league still add up.
--   Players: 1 creator, 2 to 4 participants, 5 takes over from 4, 6 admin.
--   Twelve sprinters at 10 credits; budget 100; three competitions, so a single round.
-- Two calls at the very same moment: cheater_manager_race. Rolled back at the end.
begin;
select plan(57);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('c3236500-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('c3236500-0000-0000-00aa-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c3236500-0000-0000-00cc-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.act(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.league() returns uuid language sql stable security definer as $$
  select id from public.manager_leagues where name = 'Triche Mercato'
$$;
-- The error code of a call sent by player n, « ok » without one.
create function pg_temp.sent(n int, p_call text) returns text language plpgsql as $$
begin
  perform pg_temp.act(n);
  execute 'select ' || p_call;
  return 'ok';
exception when others then
  return sqlstate;
end $$;
create function pg_temp.bid(n int, p_athlete int, p_amount bigint) returns text language sql as $$
  select pg_temp.sent(n, format('place_manager_bid(%L, %L, %s)', pg_temp.league(),
                                pg_temp.a(p_athlete), p_amount))
$$;
-- The codes of every call of a list, each sent by player n.
create function pg_temp.all_sent(n int, p_calls text[]) returns text language sql as $$
  select string_agg(distinct pg_temp.sent(n, x), ' ') from unnest(p_calls) x
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.c(int), pg_temp.act(int),
  pg_temp.league(), pg_temp.sent(int, text), pg_temp.bid(int, int, bigint),
  pg_temp.all_sent(int, text[]) to authenticated;

-- What the league holds, « player:athlete:credits ».
create function pg_temp.won() returns text language sql as $$
  select coalesce(string_agg(ltrim(right(user_id::text, 2), '0') || ':'
           || ltrim(right(athlete_id::text, 2), '0') || ':' || amount, ' '
           order by user_id, athlete_id), 'nothing')
  from manager_awards where league_id = pg_temp.league()
$$;
create function pg_temp.bids() returns text language sql as $$
  select coalesce(string_agg(ltrim(right(user_id::text, 2), '0') || ':'
           || ltrim(right(athlete_id::text, 2), '0') || ':' || amount, ' '
           order by user_id, athlete_id), 'nothing')
  from manager_bids where league_id = pg_temp.league()
$$;
-- The accounts of the league: nobody over the budget with what they reserve, every athlete in one
-- team, every team held by a participant, nobody lined up who is not in the team.
create function pg_temp.accounts() returns text language sql as $$
  select coalesce(string_agg(x, ', '), 'sound') from (
    select 'over the budget: ' || m.user_id as x from manager_members m
    where m.league_id = pg_temp.league()
      and private.manager_spent(m.league_id, m.user_id)
          + (select coalesce(sum(amount), 0) from manager_bids b
             where b.league_id = m.league_id and b.user_id = m.user_id) > 100
    union all
    select 'two owners: ' || athlete_id from manager_awards
    where league_id = pg_temp.league() group by athlete_id having count(*) > 1
    union all
    select 'an athlete of nobody: ' || athlete_id from manager_awards w
    where league_id = pg_temp.league()
      and not exists (select 1 from manager_members m
                      where m.league_id = w.league_id and m.user_id = w.user_id)
    union all
    select 'lined up out of the team: ' || u from manager_lineups l, unnest(l.athlete_ids) u
    where l.league_id = pg_temp.league()
      and not exists (select 1 from manager_awards w
                      where w.league_id = l.league_id and w.user_id = l.user_id
                        and w.athlete_id = u)) t
$$;

insert into auth.users (id, email)
select pg_temp.p(n), 'triche-mercato-' || n || '@example.test' from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Triche Mercato ' || n, now(), n = 6 from generate_series(1, 6) n;
insert into athletes (id, slug, name, country_code, gender, manager_price)
select pg_temp.a(n), 'triche-mercato-' || n, 'Triche Sprint ' || chr(64 + n), 'FRA', 'F', 10
from generate_series(1, 12) n;
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.a(n), '100 m', true from generate_series(1, 12) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'triche-mercato-' || n, 'Triche Meeting ' || n, d, d
from generate_series(1, 3) n,
  lateral (select (now() at time zone 'Europe/Paris')::date + 20 * n as d) x;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.c(n), 'triche-mercato-' || n, '100 m', 'F', now() + n * interval '20 days',
       now() + n * interval '20 days'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select e.id, pg_temp.a(n) from events e, generate_series(1, 12) n where e.slug like 'triche-mercato-%';
insert into competition_athletes (competition_id, athlete_id)
select pg_temp.c(c), pg_temp.a(n) from generate_series(1, 3) c, generate_series(1, 12) n
on conflict do nothing;
insert into manager_competitions (competition_id) select pg_temp.c(n) from generate_series(1, 3) n;

-- The league, as the screens make it; small rules, so that a few athletes are enough.
set local role authenticated;
select pg_temp.act(1);
select create_manager_league('Triche Mercato', false,
  array[pg_temp.c(1), pg_temp.c(2), pg_temp.c(3)], 4);
reset role;
update manager_leagues
set rules = '{"budget": 100, "minTeamSize": 2, "tablesDivisor": 10, "bonuses": {},
  "lineup": {"max": 2, "bench": 1, "perFamily": 2, "families": 3},
  "rounds": {"firstHours": 48, "longRounds": 1, "nextHours": 24},
  "quotas": [{"family": "sprint", "min": 2, "minPerSex": 0, "maxPerSex": 5}]}'
where id = pg_temp.league();
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.p(n) from generate_series(2, 4) n;
set local role authenticated;

-- 1. The mercato opens: amounts out of bounds.
select is(pg_temp.sent(1, format('launch_manager_mercato(%L)', pg_temp.league())), 'ok',
  'the creator opens the mercato');
select is(array[pg_temp.bid(1, 1, -5), pg_temp.bid(1, 1, 0), pg_temp.bid(1, 1, 9)],
  array['FT017', 'FT017', 'FT017'], 'a bid below the price, null or negative is refused');
select is(pg_temp.sent(1, format('place_manager_bid(%L, %L, null)', pg_temp.league(), pg_temp.a(1))),
  'FT017', 'so is a bid without an amount');
select is(array[pg_temp.bid(1, 1, 101), pg_temp.bid(1, 1, 2147483647)], array['FT018', 'FT018'],
  'a bid over the budget is refused, however large');
select is(pg_temp.sent(1, format('place_manager_bid(%L, %L, %L)', pg_temp.league(), pg_temp.a(1), x)),
  '22P02', 'an amount that is not a whole number is refused: ' || x)
from unnest(array['10.5', '1e2']) x;
select is(array[pg_temp.bid(1, 1, 60), pg_temp.bid(1, 2, 40), pg_temp.bid(1, 3, 10)],
  array['ok', 'ok', 'FT018'], 'the bids together stay within the budget');
select is(array[pg_temp.bid(2, 1, 50), pg_temp.bid(3, 4, 30), pg_temp.bid(4, 5, 70)],
  array['ok', 'ok', 'ok'], 'the three others bid too');

-- 2. The price of an athlete changes while the bids run.
select is(pg_temp.sent(6, format('admin_set_athlete_price(%L, 45)', pg_temp.a(2))), 'ok',
  'the admin raises the price of an athlete');
select is(array[pg_temp.bid(2, 2, 44), pg_temp.bid(1, 2, 41)], array['FT017', 'FT017'],
  'a new bid takes the new price, for everyone');
reset role;
select is(pg_temp.bids(), '1:1:60 1:2:40 2:1:50 3:4:30 4:5:70', 'the bid already placed is kept');

-- 3. The season changes during the round: it starts tomorrow, then today. The setting takes only the
-- second half of the year, so its bounds are off in this transaction.
alter table season_settings drop constraint season_settings_cutover_month_check;
alter table season_settings drop constraint season_settings_check;
create function pg_temp.cutover(p_day date) returns int language sql as $$
  update season_settings set cutover_month = extract(month from p_day),
                             cutover_day = extract(day from p_day);
  select private.season_today();
$$;
create function pg_temp.state() returns text language sql as $$
  select pg_temp.bids() || ' / ' || pg_temp.won() || ' / '
    || (select row(l.rules, l.competition_ids, l.season_legs, l.mercato_opened_at, l.mercato_closed_at)::text
        from manager_leagues l where id = pg_temp.league())
    || ' / ' || (select row(o.*)::text from private.manager_open_round(pg_temp.league()) o)
    || ' / ' || (select string_agg(kind, ' ' order by kind) from manager_league_jokers
                 where league_id = pg_temp.league())
    || ' / ' || (select string_agg(price::text, ' ' order by athlete_id)
                 from private.manager_catalogue_athletes where athlete_id = any (
                   array(select pg_temp.a(n) from generate_series(1, 12) n)))
$$;
create temp table t_season as
select pg_temp.cutover((now() at time zone 'Europe/Paris')::date + 1) as season,
       pg_temp.state() as state;
select case when to_char(now() at time zone 'Europe/Paris', 'MM-DD') = '12-31'
  then skip('no season starts after a 31 December of the same year', 1)
  else isnt(pg_temp.cutover((now() at time zone 'Europe/Paris')::date), (select season from t_season),
            'the season of the app changes while the mercato is open') end;
select is(pg_temp.state(), (select state from t_season),
  'the bids, the rules, the round, the cards and the prices do not move');
set local role authenticated;
select is(pg_temp.bid(2, 6, 50), 'ok', 'the bids go on in the new season, on the same budget');

-- 4. The round closes once everybody finished it.
select is(pg_temp.sent(n, format('finish_manager_round(%L)', pg_temp.league())), 'ok',
  'player ' || n || ' finishes the round') from generate_series(1, 4) n;
reset role;
select is(pg_temp.won(), '1:1:60 1:2:40 2:6:50 3:4:30 4:5:70',
  'each athlete goes to the best bid, at its amount');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up after the round');
set local role authenticated;
select is(array[pg_temp.bid(1, 7, 10), pg_temp.bid(2, 7, 51), pg_temp.bid(3, 1, 70)],
  array['FT052', 'FT018', 'FT019'], 'credits spent are spent, an athlete won is not sold again');
select is(pg_temp.all_sent(2, array[
    format('place_manager_draft(%L, %L, 10)', pg_temp.league(), pg_temp.a(7)),
    format('withdraw_manager_draft(%L, %L)', pg_temp.league(), pg_temp.a(7)),
    format('validate_manager_draft(%L)', pg_temp.league())]),
  'FT054', 'the draft is closed after the first round');

-- 5. Player 4, a bid running, is replaced by player 5.
select is(array[pg_temp.bid(4, 7, 30), pg_temp.bid(3, 8, 20)], array['ok', 'ok'], 'round 2: two bids');
select is(pg_temp.sent(4, format('leave_manager_league(%L)', pg_temp.league())), 'FT015',
  'nobody walks out of an open mercato');
select is(pg_temp.sent(4, format('invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
                                 pg_temp.p(4), 'Triche Mercato 5')), 'ok', 'player 4 invites player 5');
select pg_temp.act(5);
select answer_manager_replacement((select id from my_manager_replacement_invitations()), true);
reset role;
select is(pg_temp.won() || ' / ' || pg_temp.bids(),
  '1:1:60 1:2:40 2:6:50 3:4:30 5:5:70 / 3:8:20 5:7:30',
  'the newcomer takes the athletes, the credits spent and the bids, once');
set local role authenticated;
select is(pg_temp.bid(5, 9, 10), 'FT018', 'and has no fresh budget');
select is(pg_temp.bid(4, 9, 10), '42501', 'the player replaced bids no more');

-- 6. Player 3 is removed by an admin, a bid running.
select is(pg_temp.sent(6, format('admin_remove_manager_member(%L, %L)', pg_temp.league(),
                                 pg_temp.p(3))), 'ok', 'an admin removes player 3');
reset role;
select is(pg_temp.won() || ' / ' || pg_temp.bids(), '1:1:60 1:2:40 2:6:50 5:5:70 / 5:7:30',
  'their athletes and bids are free, nobody else moves');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up after both departures');
set local role authenticated;
select is(array[pg_temp.bid(2, 4, 50), pg_temp.bid(3, 4, 10)], array['ok', '42501'],
  'the athlete given back is for sale again, not for the one who left');

-- 7. The mercato ends; everything sent after it is refused.
reset role;
select private.finish_manager_mercato(pg_temp.league());
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up at the end of the mercato');
create temp table t_teams as select pg_temp.won() as won;
-- « player:athletes:credits left », as the admin reads them after the season.
create temp table t_members as
select array_agg(ltrim(right(m.user_id::text, 2), '0') || ':' || w.athletes || ':' || 100 - w.credits
                 order by m.user_id) as rows
from manager_members m, lateral (select count(*) as athletes, coalesce(sum(amount), 0) as credits
                                 from manager_awards a
                                 where a.league_id = m.league_id and a.user_id = m.user_id) w
where m.league_id = pg_temp.league();
grant select on t_members to authenticated;
set local role authenticated;
select is(pg_temp.all_sent(2, array[
    format('place_manager_bid(%L, %L, 10)', pg_temp.league(), pg_temp.a(12)),
    format('withdraw_manager_bid(%L, %L)', pg_temp.league(), pg_temp.a(4)),
    format('finish_manager_round(%L)', pg_temp.league()),
    format('close_my_manager_mercato(%L)', pg_temp.league()),
    format('place_manager_draft(%L, %L, 10)', pg_temp.league(), pg_temp.a(12)),
    format('validate_manager_draft(%L)', pg_temp.league())]),
  'FT016 FT054', 'every call of the mercato is refused once it is over');
select is(pg_temp.all_sent(1, array[
    format('launch_manager_mercato(%L)', pg_temp.league()),
    format('set_manager_mercato(%L, now(), ''auto'')', pg_temp.league()),
    format('set_manager_competitions(%L, %L, 4)', pg_temp.league(), array[pg_temp.c(1)]),
    format('delete_manager_league(%L)', pg_temp.league())]),
  'FT015', 'the creator neither opens it again, nor changes the league, nor deletes it');
select pg_temp.act(2);
select is((select count(*)::int from manager_round_progress(pg_temp.league())), 0,
  'no round is under way any more');

-- 8. The lineup and the cards of the first matchday, then its start.
create function pg_temp.sheet(variadic p_athletes int[]) returns text language sql as $$
  select format('save_manager_lineup(%L, %L, %L)', pg_temp.league(), pg_temp.c(1),
    jsonb_build_object('starters', (select jsonb_agg(jsonb_build_object('athlete', pg_temp.a(x)))
                                    from unnest(p_athletes) x), 'bench', '[]'::jsonb))
$$;
select is(array[pg_temp.sent(1, pg_temp.sheet(1, 6)), pg_temp.sent(1, pg_temp.sheet(1, 1)),
                pg_temp.sent(1, pg_temp.sheet(1, 2))],
  array['FT024', 'FT024', 'ok'],
  'an athlete of another team, or the same one twice, is refused; the own team is not');
reset role;
update events set starts_at = now() - interval '1 minute', lock_at = now() - interval '1 minute'
where slug = 'triche-mercato-1';
set local role authenticated;
select is(pg_temp.all_sent(1, array[pg_temp.sheet(2, 1),
    format('play_manager_joker(%L, %L, ''captain'', %L)', pg_temp.league(), pg_temp.c(1), pg_temp.a(1)),
    format('remove_manager_joker(%L, %L)', pg_temp.league(), pg_temp.c(1))]),
  'FT023', 'once the competition has started, neither the lineup nor the cards move');
select is((select array_agg(role || slot || ':' || ltrim(right(athlete_id::text, 2), '0') order by slot)
           from my_manager_sheet(pg_temp.league(), pg_temp.c(1)) where role is not null),
  array['starter1:1', 'starter2:2'], 'the match sheet is the one validated before the start');

-- 9. The admin changes the general rules and a price: a league under way keeps its own.
select is(pg_temp.sent(6, format('admin_set_athlete_price(%L, 99)', pg_temp.a(1))), 'ok',
  'the admin changes the price of an athlete already won');
select is(pg_temp.sent(6, format('admin_set_athlete_manager_profile(%L, ''out'')', pg_temp.a(1))), 'ok',
  'and says the athlete is injured');
select is(pg_temp.sent(6, format('admin_set_manager_rules(%L, %L)',
                                 (select jsonb_set(rules, '{budget}', '900') from manager_rules), array['triche-mercato-1'])),
  'ok', 'and gives the next leagues 900 credits');
reset role;
select is(pg_temp.won() || (select rules ->> 'budget' from manager_leagues where id = pg_temp.league()),
  (select won from t_teams) || '100', 'no team, no credit and no budget of the league moves');
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up at the start of the season');

-- 10. The season is over: the three matchdays have their results and their scores.
update events set starts_at = now() - interval '1 minute', lock_at = now() - interval '1 minute'
where slug like 'triche-mercato-%';
insert into results (event_id, athlete_id, rank)
select id, pg_temp.a(1), 1 from events where slug like 'triche-mercato-%';
select pg_temp.act(6);
select admin_set_manager_scores(pg_temp.c(n), (
  select jsonb_agg(jsonb_build_object('league_id', league_id, 'user_id', user_id, 'lined_up', false,
                                      'total', 0, 'hungarian', 0, 'bonus', 0))
  from manager_members where league_id = pg_temp.league())) from generate_series(1, 3) n;
select is((select count(*)::int from manager_honours where league_id = pg_temp.league()), 1,
  'the season is over');
set local role authenticated;
select is(pg_temp.sent(2, format('invite_manager_replacement(%L, %L, ''Triche Mercato 4'')',
                                 pg_temp.league(), pg_temp.p(2))), 'FT083',
  'nobody is replaced any more');
select pg_temp.act(2);
select is((select array_agg(user_id) from manager_takeovers(pg_temp.league())), array[pg_temp.p(5)],
  'the takeover of the mercato is still told, once');
-- What the calls of the lineup and of the mercato answer once all is over: the same, and nothing new.
select is((select array_agg(x ->> 'athlete_id' order by n)
           from jsonb_array_elements(manager_starter_records(pg_temp.league(), pg_temp.c(1)))
                with ordinality as r(x, n)), null, 'player 2 lined nobody up, and has no starter to read');
select is((select count(*)::int from manager_catalogue(pg_temp.league())
           where available and athlete_id in (select athlete_id from manager_awards
                                              where league_id = pg_temp.league())), 0,
  'the catalogue offers no athlete already in a team');
select is((select count(*)::int from my_manager_replacement_notices()), 0, 'no notice is left running');
select is((select rounds_left || ' of ' || rounds_total
           from manager_replacement_place(pg_temp.league(), pg_temp.p(2))), '0 of 3',
  'a place of a finished season has no matchday left to hand over');
select pg_temp.act(6);
select is((select array_agg(ltrim(right(user_id::text, 2), '0') || ':' || team_size || ':' || budget_left
                            order by user_id)
           from admin_manager_league_members(pg_temp.league())), (select rows from t_members),
  'the admin reads the same teams and credits as after the mercato');
select is((select count(*)::int from admin_manager_mercato_members(pg_temp.league())), 3,
  'and the three participants left');
select is((select array_agg(ltrim(right(x::text, 2), '0') order by x)
           from admin_manager_lined_up((select id from events where slug = 'triche-mercato-1')) x),
  array['1', '2'], 'and the athletes lined up on the first matchday');
reset role;
select is(pg_temp.accounts(), 'sound', 'the credits and the athletes add up at the end of the season');

-- 11. The admin deletes the finished league: nothing of it is left.
set local role authenticated;
select is(pg_temp.sent(6, format('admin_delete_manager_league(%L)', pg_temp.league())), 'ok',
  'the admin deletes the league');
reset role;
select is((select count(*) from manager_awards w where w.user_id in (select pg_temp.p(n) from generate_series(1, 6) n))
        + (select count(*) from manager_scores x where x.user_id in (select pg_temp.p(n) from generate_series(1, 6) n)),
  0::bigint, 'no team and no score are left behind');

select * from finish();
rollback;
