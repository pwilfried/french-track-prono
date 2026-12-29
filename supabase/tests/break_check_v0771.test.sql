-- pgTAP: the attacks of the v0.77.1 break check that the database pushes back (#3086). Everybody
-- leaves a Manager season but one, then the last one; nothing of an account stays; a creator by
-- inheritance has no right elsewhere; honours corrected to a tie, cancelled, restored, after the
-- champion left; a player cannot rewrite them. Rolled back at the end.
begin;
select plan(33);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a3086a30-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c3086000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(n int) returns uuid language sql immutable as $$
  select ('e3086000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3086000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.l(n int) returns uuid language sql immutable as $$
  select ('13086000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'session_id', pg_temp.p(n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.c(int), pg_temp.e(int), pg_temp.a(int),
  pg_temp.l(int), pg_temp.act_as(int) to authenticated;

-- 1 to 4: season 1; 5 and 6: season 2; 7 to 10: mercato 3; 11 is an admin.
insert into auth.users (id, email)
select pg_temp.p(n), 'cassetout-' || n || '@example.test' from generate_series(1, 11) n;
insert into auth.sessions (id, user_id)
select pg_temp.p(n), pg_temp.p(n) from generate_series(1, 10) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Cassetout ' || n, now(), n = 11 from generate_series(1, 11) n;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'cassetout-' || n, 'Cassetoute ' || n, 'FRA', 'F' from generate_series(1, 3) n;
-- 1 to 3: the season of league 1; 4: that of league 2; 5 to 7: to come, for league 3.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'cassetout-c' || n, 'Casse journee ' || n, d, d
from (select n, (now() at time zone 'Europe/Paris')::date + case when n < 5 then n - 6 else 10 * n end as d
      from generate_series(1, 7) n) x;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.e(n), pg_temp.c(n), 'cassetout-100-' || n, '100 m', 'F',
       now() - interval '6 days' + n * interval '1 day', now() - interval '6 days' + n * interval '1 day'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select pg_temp.e(n), pg_temp.a(m) from generate_series(1, 4) n, generate_series(1, 3) m;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at, season_legs)
values
  (pg_temp.l(1), 'Casse Saison', pg_temp.p(1), public_manager_rules(),
   array[pg_temp.c(1), pg_temp.c(2), pg_temp.c(3)], now() - interval '20 days', 1),
  (pg_temp.l(2), 'Casse Titre', pg_temp.p(5), public_manager_rules(), array[pg_temp.c(4)],
   now() - interval '20 days', 1),
  (pg_temp.l(3), 'Casse Mercato', pg_temp.p(7), public_manager_rules(),
   array[pg_temp.c(5), pg_temp.c(6), pg_temp.c(7)], now() - interval '1 day', 1);
insert into manager_members (league_id, user_id, joined_at)
select pg_temp.l(case when n <= 4 then 1 when n <= 6 then 2 else 3 end), pg_temp.p(n),
       now() - interval '20 days' + n * interval '1 hour'
from generate_series(1, 10) n;
insert into manager_matchdays (league_id, round, competition_id, bonus)
values (pg_temp.l(1), 1, pg_temp.c(1), false), (pg_temp.l(1), 2, pg_temp.c(2), false),
       (pg_temp.l(1), 3, pg_temp.c(3), false), (pg_temp.l(2), 1, pg_temp.c(4), false);
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.l(1), 1, pg_temp.p(1), pg_temp.p(2)), (pg_temp.l(1), 1, pg_temp.p(3), pg_temp.p(4)),
  (pg_temp.l(1), 2, pg_temp.p(1), pg_temp.p(3)), (pg_temp.l(1), 2, pg_temp.p(4), pg_temp.p(2)),
  (pg_temp.l(1), 3, pg_temp.p(4), pg_temp.p(1)), (pg_temp.l(1), 3, pg_temp.p(2), pg_temp.p(3)),
  (pg_temp.l(2), 1, pg_temp.p(5), pg_temp.p(6));
update manager_leagues set mercato_closed_at = now() - interval '10 days'
where id in (pg_temp.l(1), pg_temp.l(2));

-- The admin sends a sheet (athletes in the order of their places; none: the result is taken off).
create function pg_temp.sheet(p_event int, p_order int[]) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(11);
  set local role authenticated;
  perform admin_set_performances(pg_temp.e(p_event), (
    select coalesce(jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(x), 'status', 'ok',
                                                 'place', n)), '[]'::jsonb)
    from unnest(p_order) with ordinality as o(x, n)));
  reset role;
end $$;
-- The app then sends the Manager scores, a line per player: [player, total].
create function pg_temp.score(p_league int, p_competition int, p_lines int[][]) returns void
language plpgsql as $$
begin
  perform pg_temp.act_as(11);
  set local role authenticated;
  perform admin_set_manager_scores(pg_temp.c(p_competition), (
    select jsonb_agg(jsonb_build_object('league_id', pg_temp.l(p_league),
             'user_id', pg_temp.p(p_lines[i][1]), 'lined_up', true, 'total', p_lines[i][2],
             'hungarian', p_lines[i][2], 'bonus', 0))
    from generate_subscripts(p_lines, 1) i));
  reset role;
end $$;
create function pg_temp.leave(n int) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(n);
  set local role authenticated;
  perform delete_my_account();
  reset role;
end $$;
-- The tables of the app that still carry the id, the pseudo or the e-mail of a player. The admin
-- log is apart: it keeps what the admins did.
create function pg_temp.traces(n int) returns text[] language plpgsql as $$
declare
  v_table regclass;
  v_found boolean;
  v_out text[] := '{}';
begin
  for v_table in select c.oid from pg_class c
                 where c.relkind = 'r' and c.relname <> 'admin_actions'
                   and c.relnamespace in ('public'::regnamespace, 'private'::regnamespace) loop
    execute format('select exists (select 1 from %s t where t::text like any ($1))', v_table)
      into v_found
      using array['%' || pg_temp.p(n)::text || '%', '%Cassetout ' || n || '"%',
                  '%cassetout-' || n || '@%'];
    if v_found then
      v_out := v_out || v_table::text;
    end if;
  end loop;
  return v_out;
end $$;
-- « Cassetout 5 1 3 | parti 2 0 »: pseudo, rank, points of the honours.
create function pg_temp.standings(p_league int) returns text language sql as $$
  select string_agg(format('%s %s %s', coalesce(p.pseudo, 'parti'), x ->> 'rank', x ->> 'points'),
                    ' | ' order by n)
  from manager_honours h, jsonb_array_elements(h.standings) with ordinality as s(x, n)
  left join profiles p on p.id = (x ->> 'user_id')::uuid
  where h.league_id = pg_temp.l(p_league)
$$;
create function pg_temp.champion(p_league int) returns text language sql as $$
  select coalesce(p.pseudo, 'personne') from manager_honours h
  left join profiles p on p.id = h.champion_id where h.league_id = pg_temp.l(p_league)
$$;
create function pg_temp.owner_of(n int) returns uuid language sql as $$
  select owner_id from manager_leagues where id = pg_temp.l(n)
$$;

-- 1. All leave the season but one, the same day ---------------------------------------------------

select pg_temp.sheet(1, array[1, 2, 3]);
select pg_temp.score(1, 1, array[[1, 900], [2, 800], [3, 700], [4, 950]]);
select ok(cardinality(pg_temp.traces(1)) > 3, 'the search for traces finds a player still there');
select lives_ok($$select pg_temp.leave(1)$$, 'the creator leaves');
select lives_ok($$select pg_temp.leave(2)$$, 'the one who inherited the league leaves the same day');
select lives_ok($$select pg_temp.leave(3)$$, 'and so does the next one');
select is(pg_temp.owner_of(1), pg_temp.p(4), 'the league goes to the last participant');
select is(pg_temp.traces(n), '{}'::text[], format('nothing of account %s is left in the app', n))
from generate_series(1, 3) n;
select is((select array_agg(total order by total) from manager_scores
           where league_id = pg_temp.l(1)), array[700, 800, 900, 950],
  'the matchday played keeps its four scores');
select is((select array_agg(distinct empty_teams) from manager_leagues where id = pg_temp.l(1)),
  array[3], 'three teams are empty');
select pg_temp.act_as(4);
set local role authenticated;
select ok(manager_feed(pg_temp.l(1))::text !~ 'Cassetout [123]"',
  'the feed names nobody who left');
reset role;

select pg_temp.sheet(n, array[1, 2, 3]) from generate_series(2, 3) n;
select pg_temp.score(1, 2, array[[4, 500]]);
select pg_temp.score(1, 3, array[[4, 500]]);
select is(pg_temp.standings(1), 'Cassetout 4 1 9 | parti 2 4 | parti 3 2 | parti 4 1',
  'the season ends with a single player, two empty teams drawing 0 to 0');
select is(pg_temp.champion(1), 'Cassetout 4', 'who is its champion');

-- 2. The creator by inheritance has no right over another league ----------------------------------

select pg_temp.act_as(4);
set local role authenticated;
select throws_ok($$select launch_manager_mercato(pg_temp.l(3))$$, '42501', null,
  'they do not launch the mercato of another league');
select throws_ok($$select delete_manager_league(pg_temp.l(2))$$, '42501', null,
  'nor delete another league');
select is((select count(*)::int from manager_honours where league_id = pg_temp.l(2))
          + (select count(*)::int from manager_leagues where id = pg_temp.l(2)), 0,
  'nor read it');
reset role;

-- 3. The honours corrected ------------------------------------------------------------------------

select pg_temp.sheet(4, array[1, 2, 3]);
select pg_temp.score(2, 4, array[[5, 800], [6, 900]]);
select is(pg_temp.champion(2), 'Cassetout 6', 'the season is over');

select pg_temp.act_as(5);
set local role authenticated;
select throws_ok($$update manager_honours set champion_id = pg_temp.p(5)$$, '42501', null,
  'a player does not write the honours');
select throws_ok($$select admin_set_performances(pg_temp.e(4), '[]')$$, '42501', null,
  'nor correct a result');
select throws_ok($$select admin_set_manager_scores(pg_temp.c(4), '[]')$$, '42501', null,
  'nor send Manager scores');
reset role;

select pg_temp.sheet(4, array[2, 1, 3]);
select pg_temp.score(2, 4, array[[5, 700], [6, 700]]);
select is(pg_temp.standings(2), 'Cassetout 5 1 1 | Cassetout 6 1 1',
  'corrected to a full tie, both are first');
select is(pg_temp.champion(2), 'Cassetout 5', 'and the one who joined first is the only champion');

-- Corrected twice before the scores are computed: the last sheet counts.
select pg_temp.sheet(4, array[3, 2, 1]);
select pg_temp.sheet(4, array[1, 2, 3]);
select pg_temp.score(2, 4, array[[5, 800], [6, 900]]);
select is(pg_temp.champion(2), 'Cassetout 6', 'two corrections in a row give one champion');

-- The result taken off, the event cancelled: nobody scores. Then restored, with its result.
select pg_temp.sheet(4, '{}');
select pg_temp.score(2, 4, array[[5, 0], [6, 0]]);
select is(pg_temp.champion(2), 'Cassetout 6', 'a result taken off does not touch the title yet');
select pg_temp.act_as(11);
set local role authenticated;
select admin_cancel_event('cassetout-100-4', 'weather');
reset role;
select pg_temp.score(2, 4, array[[5, 0], [6, 0]]);
select is(pg_temp.standings(2), 'Cassetout 5 1 1 | Cassetout 6 1 1',
  'the event cancelled, the honours follow: a draw');
select pg_temp.act_as(11);
set local role authenticated;
select admin_restore_event('cassetout-100-4');
reset role;
select pg_temp.sheet(4, array[1, 2, 3]);
select pg_temp.score(2, 4, array[[5, 800], [6, 900]]);
select is(pg_temp.standings(2), 'Cassetout 6 1 3 | Cassetout 5 2 0',
  'restored with its result, the first standings come back');

-- The champion leaves: the place stays first, and a correction does not give the title away.
select lives_ok($$select pg_temp.leave(6)$$, 'the champion deletes their account');
select is(pg_temp.traces(6), '{}'::text[], 'nothing of the champion is left in the app');
select is(pg_temp.standings(2), 'parti 1 3 | Cassetout 5 2 0', 'their place stays first');
select pg_temp.sheet(4, array[2, 1, 3]);
select pg_temp.score(2, 4, array[[5, 950], [6, 100]]);
select is(pg_temp.standings(2), 'parti 1 3 | Cassetout 5 2 0',
  'a head-to-head against someone gone stays as it was played, even corrected');

-- 4. All leave the mercato but one ----------------------------------------------------------------

select pg_temp.leave(n) from generate_series(7, 9) n;
update manager_leagues set mercato_closed_at = now() where id = pg_temp.l(3);
select is((select array[count(distinct round), count(distinct x),
                        count(*) filter (where x = pg_temp.p(10))]::int[]
           from manager_fixtures f, unnest(array[home_id, away_id]) x
           where f.league_id = pg_temp.l(3)), array[3, 4, 3],
  'the season starts: three matchdays, four teams, a head-to-head each time for the one left');

-- 5. The last one leaves --------------------------------------------------------------------------

select lives_ok($$select pg_temp.leave(4)$$, 'the last participant leaves');
select is((select count(*)::int from manager_leagues where id = pg_temp.l(1)), 0,
  'the league goes with them');

select * from finish();
rollback;
