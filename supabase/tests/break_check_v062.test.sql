-- pgTAP (#2140): the attacks of the v0.62 break check that the database repels.
--   A. The players, the format and the competitions of a league: nobody but its creator changes
--      them, never to a number of players out of 4, 6, 8, 10, and never by writing the tables.
--   B. The lineups: a forged lineup (three sprinters for two places, an athlete of another team, a
--      jumper on the throws place of a league of four families) is refused, an opponent's lineup
--      cannot be read before the lock, and a league created with four families keeps its rules
--      when the admin changes the general ones.
-- Athletes of the leagues of part B (c1, open):
--   1 F 100 m   2 M 100 m   3 F 200 m   4 M 800 m   5 F 800 m   6 F long jump   7 M triple jump
--   8 M shot put   9 M 1500 m (the team of player 2)
-- Everything is rolled back at the end.
begin;
select plan(20);

insert into auth.users (id, email)
select ('b2140000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'break62-' || n || '@example.test'
from (values (1), (2), (9), (10)) t(n);
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select ('b2140000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'Casse62 ' || n, now(), n = 10
from (values (1), (2), (9), (10)) t(n);

create function pg_temp.as_player(p_n int, p_aal text default 'aal2') returns void
language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'b2140000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('b2140000-0000-0000-0000-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
-- A write straight into a table: 'denied', or the number of rows it changed.
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare v_rows int;
begin
  execute p_sql;
  get diagnostics v_rows = row_count;
  return v_rows::text;
exception when insufficient_privilege then
  return 'denied';
end $$;
grant execute on function pg_temp.as_player(int, text), pg_temp.player(int), pg_temp.try(text)
  to authenticated;

-- A. Six season competitions, far ahead, eligible.
insert into competitions (slug, name, starts_on, ends_on, status)
select 'break62-season-' || n, 'Saison casse ' || n, current_date + 30 + 7 * n,
       current_date + 30 + 7 * n, 'upcoming'::event_status
from generate_series(1, 6) n;
insert into manager_competitions (competition_id)
select id from competitions where slug like 'break62-season-%';
create function pg_temp.season() returns uuid[] language sql stable as $$
  select array_agg(id order by starts_on) from competitions where slug like 'break62-season-%'
$$;
grant execute on function pg_temp.season() to authenticated;

set local role authenticated;
select pg_temp.as_player(1);
select create_manager_league('Casse A', false, pg_temp.season(), 4);
reset role;
create temp table t_league as select id from manager_leagues where name = 'Casse A';
grant select on t_league to authenticated;

set local role authenticated;
select pg_temp.as_player(9);
select throws_ok($$select set_manager_competitions((select id from t_league), pg_temp.season(), 6)$$,
  '42501', null, 'a player outside the league does not change its number of players');

select pg_temp.as_player(1);
select throws_ok($$select set_manager_competitions((select id from t_league), pg_temp.season(), 5)$$,
  'FT025', null, 'the creator cannot choose 5 players');
select throws_ok($$select set_manager_competitions((select id from t_league), pg_temp.season(), 12)$$,
  'FT025', null, 'the creator cannot choose 12 players');
select throws_ok($$select set_manager_competitions((select id from t_league), pg_temp.season(), 0)$$,
  'FT025', null, 'the creator cannot choose 0 players');
select throws_ok($$select set_manager_competitions((select id from t_league), pg_temp.season(), -4)$$,
  'FT025', null, 'the creator cannot choose -4 players');
select throws_ok($$select create_manager_league('Casse Vide', false, pg_temp.season(), null)$$,
  'FT025', null, 'a league without a number of players is refused');

select ok(pg_temp.try($$update manager_leagues
    set player_target = 10, season_legs = 1, competition_ids = '{}', mercato_opened_at = now()
    where id = (select id from t_league)$$) in ('denied', '0'),
  'the creator cannot write the players, the format, the competitions or the launch in the table');
select pg_temp.as_player(9);
select ok(pg_temp.try(format($$insert into manager_members (league_id, user_id) values (%L, %L)$$,
    (select id from t_league), pg_temp.player(9))) in ('denied', '0'),
  'a player cannot take a place by writing the members table');
reset role;
select is((select player_target || '/' || coalesce(season_legs::text, 'none') || '/'
                  || cardinality(competition_ids) || '/' || (mercato_opened_at is null)
           from manager_leagues where id = (select id from t_league)),
  '4/none/6/true', 'the league keeps its 4 players, no format, its 6 competitions, not launched');
select is((select count(*)::int from manager_members where league_id = (select id from t_league)),
  1, 'the league keeps its creator alone');

-- B. Two leagues with their mercato over: « Trois » (three families, two places each, a bench of
-- one; players 1 and 2) and « Quatre », created before #2099 (no `families`: four families, one
-- place each; player 1).
create function pg_temp.athlete(p_n int) returns uuid language sql immutable as $$
  select ('b2140000-0000-0000-0000-0000000001' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.competition() returns uuid language sql immutable as $$
  select 'b2140000-0000-0000-0000-0000000000c1'::uuid
$$;
create function pg_temp.league(p_families int) returns uuid language sql immutable as $$
  select ('b2140000-0000-0000-0000-0000000000f' || p_families)::uuid
$$;
grant execute on function pg_temp.athlete(int), pg_temp.competition(), pg_temp.league(int)
  to authenticated;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.athlete(n), 'break62-' || n, 'Casse Athlete ' || n, 'FRA', sex
from (values (1, 'F'), (2, 'M'), (3, 'F'), (4, 'M'), (5, 'F'), (6, 'F'), (7, 'M'), (8, 'M'),
             (9, 'M')) as t(n, sex);
insert into athlete_disciplines (athlete_id, discipline, is_primary)
select pg_temp.athlete(n), discipline, true
from (values (1, '100 m'), (2, '100 m'), (3, '200 m'), (4, '800 m'), (5, '800 m'),
             (6, 'Saut en longueur'), (7, 'Triple saut'), (8, 'Lancer du poids'),
             (9, '1500 m')) as t(n, discipline);
insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.competition(), 'break62-c1', 'Casse Meeting', current_date + 3, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.competition(), 'break62-e' || k, discipline, gender, now() + interval '2 days',
       now() + interval '2 days'
from (values (1, '100 m', 'F'), (2, '100 m', 'M'), (3, '200 m', 'F'), (4, '800 m', 'M'),
             (5, '800 m', 'F'), (6, 'Saut en longueur', 'F'), (7, 'Triple saut', 'M'),
             (8, 'Lancer du poids', 'M'), (9, '1500 m', 'M')) as t(k, discipline, gender);
insert into entries (event_id, athlete_id)
select e.id, pg_temp.athlete(k) from events e, generate_series(1, 9) k
where e.slug = 'break62-e' || k;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values
  (pg_temp.league(3), 'Casse Trois', pg_temp.player(1),
   '{"budget": 100, "minTeamSize": 7,
     "quotas": [{"family": "sprint", "min": 2, "minPerSex": 0, "maxPerSex": 3},
                {"family": "distance", "min": 2, "minPerSex": 0, "maxPerSex": 3},
                {"family": "field", "min": 2, "minPerSex": 0, "maxPerSex": 3}],
     "lineup": {"max": 6, "perFamily": 2, "bench": 1, "families": 3}}',
   array[pg_temp.competition()], now() - interval '3 days', now() - interval '1 day'),
  (pg_temp.league(4), 'Casse Quatre', pg_temp.player(1),
   '{"budget": 100, "minTeamSize": 5,
     "quotas": [{"family": "sprint", "min": 1, "minPerSex": 0, "maxPerSex": 3},
                {"family": "distance", "min": 1, "minPerSex": 0, "maxPerSex": 3},
                {"family": "jumps", "min": 1, "minPerSex": 0, "maxPerSex": 3},
                {"family": "throws", "min": 1, "minPerSex": 0, "maxPerSex": 3}],
     "lineup": {"max": 4, "perFamily": 1, "bench": 1}}',
   array[pg_temp.competition()], now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(3), pg_temp.player(1)), (pg_temp.league(3), pg_temp.player(2)),
  (pg_temp.league(4), pg_temp.player(1));
insert into manager_rounds (league_id, round, ends_at)
select pg_temp.league(f), 1, now() from (values (3), (4)) t(f);
insert into manager_awards (league_id, athlete_id, user_id, amount, round)
select pg_temp.league(3), pg_temp.athlete(a), pg_temp.player(case when a = 9 then 2 else 1 end), 5, 1
from generate_series(1, 9) a
union all
select pg_temp.league(4), pg_temp.athlete(a), pg_temp.player(1), 5, 1
from (values (1), (4), (6), (7), (8)) t(a);
create temp table t_rules as select id, rules from manager_leagues
where id in (pg_temp.league(3), pg_temp.league(4));

create function pg_temp.save(p_families int, p_starters int[], p_bench int[]) returns text
language sql as $$
  select format('select save_manager_lineup(%L, %L, %L)', pg_temp.league(p_families),
    pg_temp.competition(),
    jsonb_build_object(
      'starters', (select jsonb_agg(jsonb_build_object('athlete', pg_temp.athlete(s)) order by o)
                   from unnest(p_starters) with ordinality u(s, o)),
      'bench', coalesce((select jsonb_agg(jsonb_build_object('athlete', pg_temp.athlete(b))
                                          order by o)
                         from unnest(p_bench) with ordinality u(b, o)), '[]')))
$$;
grant execute on function pg_temp.save(int, int[], int[]) to authenticated;

set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(pg_temp.save(3, array[1, 2, 4, 5, 6, 8], array[3]),
  'two sprinters, two distance runners and two field athletes line up in the league of three');
select throws_ok(pg_temp.save(3, array[1, 2, 3, 4, 6, 8], '{}'), 'FT024', null,
  'three sprinters for two sprint places are refused');
select throws_ok(pg_temp.save(3, array[1, 2, 4, 9, 6, 8], '{}'), 'FT024', null,
  'an athlete of another team is refused');
select throws_ok(pg_temp.save(4, array[1, 4, 6, 7], '{}'), 'FT024', null,
  'in the league of four families, a jumper cannot hold the throws place');
select lives_ok(pg_temp.save(4, array[1, 4, 6, 8], '{}'),
  'in the league of four families, a jumper and a thrower hold their own places');

-- The opponent, before the lock.
select pg_temp.as_player(2);
select is((select count(*)::int from manager_lineups where user_id = pg_temp.player(1))
          + (select count(*)::int from manager_lineup_entries where user_id = pg_temp.player(1)),
  0, 'an opponent reads no lineup of player 1 in the tables');
select is(manager_duel_lineups(pg_temp.league(3), pg_temp.competition()),
  '{"locked": false, "lineups": []}'::jsonb,
  'an opponent reads no lineup through the head-to-head before the lock');

-- The admin changes the general rules (three families): the leagues keep theirs.
select pg_temp.as_player(10);
select lives_ok($$select admin_set_manager_rules((select rules from manager_rules)
    || '{"budget": 600}', '{}')$$,
  'an admin with the second factor changes the general rules');
reset role;
select is((select rules from manager_leagues where id = pg_temp.league(4)),
          (select rules from t_rules where id = pg_temp.league(4)),
  'the league created with four families keeps its rules');
select is(private.manager_league_families(pg_temp.league(4)),
          array['sprint', 'distance', 'jumps', 'throws'],
  '…and still plays jumps and throws apart');

select * from finish();
rollback;
