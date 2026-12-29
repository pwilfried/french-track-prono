-- pgTAP: a result corrected once a Manager season is over (#3012). Only an official correction of a
-- result makes the honours again, whole: champion, final standings, head-to-heads, figures and the
-- trophies already drawn. The former and the new champion are told once. A computation run again, a
-- competition deleted, an athlete merged or a player gone change nothing. Rolled back at the end.
begin;
select plan(43);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a3012a30-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c3012000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(n int) returns uuid language sql immutable as $$
  select ('e3012000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('a3012000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select '13012000-0000-0000-0000-000000000001'::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'session_id', pg_temp.p(n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.c(int), pg_temp.e(int), pg_temp.a(int),
  pg_temp.league(), pg_temp.act_as(int) to authenticated, anon;

-- 1 to 4 play; 5 is an admin.
insert into auth.users (id, email)
select pg_temp.p(n), 'corrected-' || n || '@example.test' from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Corrige ' || n, now(), n = 5 from generate_series(1, 5) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/corrected-' || n, pg_temp.p(n), 'k', 'a'
from generate_series(1, 4) n;

insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'corrected-' || n, 'Corrigee ' || n, 'FRA', 'F' from generate_series(1, 4) n;
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'corrected-c' || n, 'Journee ' || n, current_date - 5 + n, current_date - 5 + n
from generate_series(1, 3) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.e(n), pg_temp.c(n), 'corrected-100-' || n, '100 m', 'F',
       now() - interval '6 days' + n * interval '1 day',
       now() - interval '6 days' + n * interval '1 day'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select pg_temp.e(n), pg_temp.a(m) from generate_series(1, 3) n, generate_series(1, 3) m;

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Ligue Corrigee', pg_temp.p(1), public_manager_rules(),
        array[pg_temp.c(1), pg_temp.c(2), pg_temp.c(3)], now() - interval '20 days');
insert into manager_members (league_id, user_id, joined_at)
select pg_temp.league(), pg_temp.p(n), now() - interval '20 days' + n * interval '1 hour'
from generate_series(1, 4) n;
insert into manager_matchdays (league_id, round, competition_id, bonus)
select pg_temp.league(), n, pg_temp.c(n), false from generate_series(1, 3) n;
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.league(), 1, pg_temp.p(1), pg_temp.p(2)), (pg_temp.league(), 1, pg_temp.p(3), pg_temp.p(4)),
  (pg_temp.league(), 2, pg_temp.p(1), pg_temp.p(3)), (pg_temp.league(), 2, pg_temp.p(2), pg_temp.p(4)),
  (pg_temp.league(), 3, pg_temp.p(1), pg_temp.p(4)), (pg_temp.league(), 3, pg_temp.p(2), pg_temp.p(3));
update manager_leagues set mercato_closed_at = now() - interval '10 days' where id = pg_temp.league();

-- The admin sends a results sheet: the athletes in the order of their places.
create function pg_temp.sheet(p_event int, p_order int[]) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(5);
  set local role authenticated;
  perform admin_set_performances(pg_temp.e(p_event), (
    select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(x), 'status', 'ok', 'place', n))
    from unnest(p_order) with ordinality as o(x, n)));
  reset role;
end $$;
-- The app then sends the Manager scores of the matchday; athlete 1 brings them all.
create function pg_temp.score(p_competition int, p_totals int[]) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(5);
  set local role authenticated;
  perform admin_set_manager_scores(pg_temp.c(p_competition), (
    select jsonb_agg(jsonb_build_object('league_id', pg_temp.league(), 'user_id', pg_temp.p(n::int),
             'lined_up', true, 'total', t, 'hungarian', t, 'bonus', 0,
             'athletes', jsonb_build_array(jsonb_build_object('athlete_id', pg_temp.a(1),
                                                              'total', t))))
    from unnest(p_totals) with ordinality as x(t, n)));
  reset role;
end $$;
-- « Corrige 1 9 | Corrige 2 6 | … »: the final standings of the honours.
create function pg_temp.standings() returns text language sql as $$
  select string_agg(format('%s %s', coalesce(p.pseudo, 'parti'), x ->> 'points'), ' | ' order by n)
  from manager_honours h, jsonb_array_elements(h.standings) with ordinality as s(x, n)
  left join profiles p on p.id = (x ->> 'user_id')::uuid
  where h.league_id = pg_temp.league()
$$;
create function pg_temp.champion() returns text language sql as $$
  select p.pseudo from manager_honours h join profiles p on p.id = h.champion_id
  where h.league_id = pg_temp.league()
$$;
-- « Corrige 1 lost | Corrige 2 won »: who is told of the title now, as the job reads it.
create function pg_temp.told() returns text language sql as $$
  select string_agg(p.pseudo || case when (d.payload ->> 'won')::boolean then ' won' else ' lost' end,
                    ' | ' order by p.pseudo)
  from private.push_judged(now()) d join profiles p on p.id = d.user_id
  where d.kind = 'title_change' and d.payload ->> 'league_id' = pg_temp.league()::text
$$;
-- The job sent them.
create function pg_temp.send() returns void language sql as $$
  insert into reminder_log (user_id, kind, evening, ref)
  select user_id, kind, evening::date, ref from private.push_judged(now()) where kind = 'title_change'
$$;

-- Rights.
select ok(not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('authenticated', f, 'execute'), f || ' is closed')
from unnest(array['private.manager_season_scores(uuid)',
                  'private.manager_palmares(uuid, jsonb, uuid[])',
                  'private.correct_manager_honours(uuid, uuid)',
                  'private.manager_title_ref(uuid, timestamptz)',
                  'private.manager_title_due(timestamptz)']) f;
select ok(not has_function_privilege('anon', 'admin_finished_manager_seasons(uuid)', 'execute'),
  'a visitor does not count the finished seasons');

-- The season: 1 wins its three head-to-heads, 2 wins two.
select pg_temp.sheet(n, array[1, 2, 3]) from generate_series(1, 3) n;
select pg_temp.score(1, array[900, 800, 100, 50]);
select pg_temp.score(2, array[900, 800, 100, 50]);
select pg_temp.act_as(5);
set local role authenticated;
select is(admin_finished_manager_seasons(pg_temp.e(1)), 0, 'no season is over yet');
reset role;
select pg_temp.score(3, array[900, 800, 100, 50]);
select is(pg_temp.standings(), 'Corrige 1 9 | Corrige 2 6 | Corrige 3 3 | Corrige 4 0',
  'the season is over');
update manager_honours set ended_at = now() - interval '3 days' where league_id = pg_temp.league();

select pg_temp.act_as(5);
set local role authenticated;
select is(admin_finished_manager_seasons(pg_temp.e(1)), 1,
  'the admin is told that a season is over on this competition');
select pg_temp.act_as(1);
select throws_ok($$select admin_finished_manager_seasons(pg_temp.e(1))$$, '42501', null,
  'a player does not count them');
reset role;

-- The trophies of the season are drawn.
insert into trophies (user_id, season, kind, metal, league_id, league_name, animal)
select pg_temp.p(n), season_of((now() at time zone 'Europe/Paris')::date), 'manager',
       (array['gold', 'silver', 'bronze'])[n], pg_temp.league(), 'Ligue Corrigee', 'lievre'
from generate_series(1, 3) n;
create function pg_temp.trophies() returns text language sql as $$
  select string_agg(p.pseudo || ' ' || t.metal, ' | ' order by p.pseudo)
  from trophies t join profiles p on p.id = t.user_id
  where t.league_id = pg_temp.league() and t.kind = 'manager'
$$;

-- A computation run again: other scores (a change of the rules), the same results.
create temp table t_first as select * from manager_honours where league_id = pg_temp.league();
select pg_temp.score(1, array[100, 800, 100, 50]);
select is((select to_jsonb(h) from manager_honours h where league_id = pg_temp.league()),
  (select to_jsonb(t) from t_first t), 'scores computed again without a correction change nothing');
select pg_temp.sheet(1, array[1, 2, 3]);
select pg_temp.score(1, array[100, 800, 100, 50]);
select is((select to_jsonb(h) from manager_honours h where league_id = pg_temp.league()),
  (select to_jsonb(t) from t_first t), 'the same results sheet sent again changes nothing');

-- A correction that leaves the champion first: the figures change, nobody is told.
select pg_temp.sheet(3, array[1, 3, 2]);
select pg_temp.score(3, array[1000, 800, 850, 50]);
select is(pg_temp.standings(), 'Corrige 1 9 | Corrige 3 6 | Corrige 2 3 | Corrige 4 0',
  'the final standings follow the corrected result');
select is(pg_temp.champion(), 'Corrige 1', 'the champion stays');
select is((select champion_changed_at from manager_honours where league_id = pg_temp.league()), null,
  'no change of champion is kept');
select is(pg_temp.told(), null, 'nobody is told when the champion stays');
select is((select (x ->> 'manager_points')::int from manager_honours h, jsonb_array_elements(h.players) x
           where h.league_id = pg_temp.league() and x ->> 'user_id' = pg_temp.p(1)::text), 2800,
  'the Manager points count the corrected matchday, the others as they were frozen');
select is((select (x #>> '{best_athlete,points}')::int
           from manager_honours h, jsonb_array_elements(h.players) x
           where h.league_id = pg_temp.league() and x ->> 'user_id' = pg_temp.p(1)::text), 2800,
  'the best athlete too');
select is(pg_temp.trophies(), 'Corrige 1 gold | Corrige 2 bronze | Corrige 3 silver',
  'the trophies follow the podium');

-- A sheet saved whose computation did not run: the honours wait for it, then follow.
select pg_temp.sheet(1, array[2, 1, 3]);
select is(pg_temp.champion(), 'Corrige 1', 'the honours wait for the computation');
select pg_temp.sheet(3, array[1, 2, 3]);
select pg_temp.score(3, array[900, 800, 100, 50]);
select pg_temp.score(1, array[700, 800, 100, 50]);
select is(pg_temp.standings(), 'Corrige 2 9 | Corrige 1 6 | Corrige 3 3 | Corrige 4 0',
  'the first of the corrected standings');
select is(pg_temp.champion(), 'Corrige 2', 'is champion');
select is((select duels #>> '{0,away_score}' from manager_honours
           where league_id = pg_temp.league()), '800', 'the head-to-heads show the corrected scores');
select is((select ended_at from manager_honours where league_id = pg_temp.league()),
  now() - interval '3 days', 'the season keeps the day it ended');
select is(pg_temp.trophies(), 'Corrige 1 silver | Corrige 2 gold | Corrige 3 bronze',
  'the gold goes to the new champion');
select is((select count(*)::int from manager_moments
           where league_id = pg_temp.league() and kind = 'trophy' and user_id = pg_temp.p(2)
             and data ->> 'updated' = 'true'), 1, 'the feed tells the podium made again');
select is(pg_temp.told(), 'Corrige 1 lost | Corrige 2 won', 'both champions are told');
select is((select payload ->> 'champion' || ' / ' || (payload ->> 'former')
           from private.push_judged(now()) where kind = 'title_change' and user_id = pg_temp.p(1)),
  'Corrige 2 / Corrige 1', 'with both names');

-- Put back before anyone was told: nothing to say.
select pg_temp.sheet(1, array[1, 2, 3]);
select pg_temp.score(1, array[900, 800, 100, 50]);
select is(pg_temp.champion(), 'Corrige 1', 'the title comes back with the result');
select is(pg_temp.told(), null, 'nobody is told of a change undone before the job ran');

-- Corrected again, told, then computed again: told once.
select pg_temp.sheet(1, array[2, 1, 3]);
select pg_temp.score(1, array[700, 800, 100, 50]);
select pg_temp.send();
select is(pg_temp.told(), null, 'told once');
select pg_temp.score(1, array[700, 800, 100, 50]);
select is(pg_temp.told(), null, 'not again when the scores are computed again');

-- Corrected back once told: a new change, told to both.
select pg_temp.sheet(1, array[1, 2, 3]);
select pg_temp.score(1, array[900, 800, 100, 50]);
update manager_honours set champion_changed_at = now() - interval '1 minute'
where league_id = pg_temp.league();
select is(pg_temp.told(), 'Corrige 1 won | Corrige 2 lost', 'a later change is told in turn');
select is((select count(*)::int from private.manager_title_due(now() + interval '3 days')), 0,
  'not days later');
update profiles set blocked_at = now() where id = pg_temp.p(2);
select is(pg_temp.told(), 'Corrige 1 won', 'a blocked account is not told');
update profiles set blocked_at = null where id = pg_temp.p(2);

-- A result still missing on the corrected matchday: its scores are provisional, the honours wait.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
values (pg_temp.e(4), pg_temp.c(1), 'corrected-200', '200 m', 'F', now() - interval '5 days',
        now() - interval '5 days');
select pg_temp.sheet(1, array[2, 1, 3]);
select pg_temp.score(1, array[700, 800, 100, 50]);
select is(pg_temp.champion(), 'Corrige 1', 'provisional scores crown nobody');
delete from events where id = pg_temp.e(4);
select pg_temp.sheet(1, array[1, 2, 3]);
select pg_temp.score(1, array[900, 800, 100, 50]);

-- A competition deleted: the honours do not move, and a later correction keeps what it brought.
create temp table t_before as select * from manager_honours where league_id = pg_temp.league();
delete from competitions where id = pg_temp.c(2);
select is((select to_jsonb(h) from manager_honours h where league_id = pg_temp.league()),
  (select to_jsonb(t) from t_before t), 'a competition deleted changes nothing');

-- An athlete merged into another: the honours keep their points, under the athlete kept.
select private.merge_athlete(pg_temp.a(1), pg_temp.a(4));
select pg_temp.score(1, array[1, 1, 1, 1]);
select is(pg_temp.standings(), 'Corrige 1 9 | Corrige 2 6 | Corrige 3 3 | Corrige 4 0',
  'an athlete merged is not a correction');

-- The third deletes their account: the honours do not move either.
select pg_temp.act_as(3);
insert into auth.sessions (id, user_id) values (pg_temp.p(3), pg_temp.p(3));
set local role authenticated;
select lives_ok($$select delete_my_account()$$, 'a participant deletes their account');
reset role;
select is(pg_temp.standings(), 'Corrige 1 9 | Corrige 2 6 | parti 3 | Corrige 4 0',
  'their place stays in the standings');
select ok(not exists (select 1 from manager_honours h where h.league_id = pg_temp.league()
                        and h::text like '%' || pg_temp.p(3)::text || '%'),
  'without their id, in the frozen scores either');

-- Then a correction of matchday 3: 4 beats 1. The rounds deleted and played against the one gone stay.
select pg_temp.act_as(5);
set local role authenticated;
select admin_set_performances(pg_temp.e(3), jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.a(2), 'status', 'ok', 'place', 1)));
reset role;
select pg_temp.score(3, array[10, 800, null, 50]);
select is(pg_temp.standings(), 'Corrige 2 6 | Corrige 1 6 | Corrige 4 3 | parti 3',
  'the matchday of the competition deleted still counts');
select is((select (x #>> '{best_athlete,athlete_id}') from manager_honours h,
             jsonb_array_elements(h.players) x
           where h.league_id = pg_temp.league() and x ->> 'user_id' = pg_temp.p(1)::text),
  pg_temp.a(4)::text, 'the best athlete is the one kept by the merge');

select * from finish();
rollback;
