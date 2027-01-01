-- pgTAP: the attacks of the v0.77.5 break check that the database pushes back (#3171). Qualifying
-- again after a withdrawal (#3169): by a player or a visitor, after the next round changed, after a
-- merge of duplicates, from a heat to a semi-final, with a number of places out of bounds. A page
-- left open during a withdrawal (#3170): what a refused podium leaves in the database. Rolled back
-- at the end.
begin;
select plan(30);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a3171000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3171000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(p_slug text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'casse3171-' || p_slug
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.list(p_ns int[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n), 'season_best', '')) from unnest(p_ns) n
$$;
-- Who is on a start list, and who is known to have left it, by number.
create function pg_temp.on_list(p_slug text) returns int[] language sql stable security definer as $$
  select array_agg(right(athlete_id::text, 1)::int order by athlete_id)
  from public.entries where event_id = pg_temp.e(p_slug)
$$;
create function pg_temp.gone(p_slug text) returns int[] language sql stable security definer as $$
  select array_agg(right(athlete_id::text, 1)::int order by athlete_id)
  from public.entry_withdrawals where event_id = pg_temp.e(p_slug)
$$;
-- The sheet of a round: athletes in the order of their places.
create function pg_temp.sheet(p_slug text, p_order int[]) returns void language sql as $$
  select public.admin_set_performances(pg_temp.e(p_slug), (
    select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(x), 'status', 'ok', 'place', n))
    from unnest(p_order) with ordinality as o(x, n)))
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.e(text), pg_temp.act_as(int),
  pg_temp.list(int[]), pg_temp.on_list(text), pg_temp.gone(text), pg_temp.sheet(text, int[])
  to authenticated, anon;

-- 1 and 2 play, 9 is the admin. Athlete 8 is a duplicate of athlete 2, entered nowhere.
insert into auth.users (id, email)
select pg_temp.p(n), 'casse3171-' || n || '@example.test' from unnest(array[1, 2, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  (pg_temp.p(1), 'Casseretour3171', now(), false), (pg_temp.p(2), 'Casseouverte3171', now(), false),
  (pg_temp.p(9), 'Casseadmin3171', now(), true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'casse3171-' || n, 'Casseretour ' || n, 'FRA', 'F' from generate_series(1, 8) n;
insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
select 'casse3171', 'Casse Retour', d - 1, d + 2, false
from (select (now() at time zone 'Europe/Paris')::date as d) t;
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'casse3171-' || x.slug, '100 m', 'F', x.round, x.at, x.at
from (values ('h1', 'series', now() - interval '5 hours'),
             ('s1', 'semi', now() - interval '3 hours'),
             ('s2', 'semi', now() - interval '2 hours'),
             ('f', 'final', now() + interval '1 day'),
             ('fb', 'final', now() + interval '2 days')) as x(slug, round, at), competitions c
where c.slug = 'casse3171';
insert into entries (event_id, athlete_id)
select pg_temp.e(x.slug), pg_temp.a(n)
from (values ('h1', 1, 3), ('s1', 1, 3), ('s2', 4, 6)) as x(slug, lo, hi),
  lateral generate_series(x.lo, x.hi) n;

set local role authenticated;
select pg_temp.act_as(9);
select admin_set_next_round('casse3171-h1', 'casse3171-s2');
select admin_set_next_round('casse3171-s1', 'casse3171-f');
select admin_set_next_round('casse3171-s2', 'casse3171-f');
select pg_temp.sheet('h1', '{1,2,3}');
select pg_temp.sheet('s1', '{1,2,3}');
select pg_temp.sheet('s2', '{4,5,6}');
select promote_to_next_round(pg_temp.e('s1'), 3);
select promote_to_next_round(pg_temp.e('s2'), 3);

-- 1. Qualifying again ------------------------------------------------------------------------------
select set_start_list(pg_temp.e('f'), pg_temp.list('{1,3,4,5,6}'));
select is(pg_temp.gone('f'), '{2}'::int[], 'the withdrawal is known before any prediction');
select is(promote_to_next_round(pg_temp.e('s2'), 3), 0, 'the other semi-final puts back nobody');
select pg_temp.sheet('s1', '{2,1,3}');
select is(promote_to_next_round(pg_temp.e('s1'), 3), 0, 'nor a correction that makes her first');
select is(pg_temp.on_list('f'), '{1,3,4,5,6}'::int[], 'the final keeps its five athletes');
select admin_set_next_round('casse3171-s1', 'casse3171-fb');
select is(promote_to_next_round(pg_temp.e('s1'), 3), 3,
  'sent to another final, the round qualifies all of its athletes there');
select admin_set_next_round('casse3171-s1', 'casse3171-f');
select is(promote_to_next_round(pg_temp.e('s1'), 3), 0, 'back to the first final, she is still out of it');
select is(promote_to_next_round(pg_temp.e('s1'), x), 0, 'places out of bounds qualify nobody: ' || coalesce(x::text, 'null'))
from unnest(array[null, 0, -1, 2147483647]) x;

-- From a heat to a semi-final that has no prediction and never will.
select promote_to_next_round(pg_temp.e('h1'), 3);
select set_start_list(pg_temp.e('s2'), pg_temp.list('{1,3,4,5,6}'));
select is(promote_to_next_round(pg_temp.e('h1'), 3), 0, 'a withdrawal from a semi-final holds too');
select is(pg_temp.on_list('s2'), '{1,3,4,5,6}'::int[], 'she is not back in it');

-- The import of a start list withdraws and puts back like the list itself.
select admin_import_start_list(pg_temp.e('f'), pg_temp.list('{1,4,5,6}'), '[]');
select promote_to_next_round(pg_temp.e('s1'), 3);
select is(pg_temp.on_list('f'), '{1,4,5,6}'::int[], 'an athlete the import left out stays out');
select admin_import_start_list(pg_temp.e('f'), pg_temp.list('{1,3,4,5,6}'), '[]');
select is(pg_temp.gone('f'), '{2}'::int[], 'an athlete it puts back is withdrawn no more');

-- 2. Without the back office -----------------------------------------------------------------------
select pg_temp.act_as(1);
select throws_ok($$select promote_to_next_round(pg_temp.e('s1'), 3)$$, '42501', null,
  'a player qualifies nobody');
select throws_ok($$select set_start_list(pg_temp.e('f'), pg_temp.list('{1,2,3,4,5,6}'))$$, '42501', null,
  'nor puts an athlete back');
select throws_ok($$insert into entry_withdrawals (event_id, athlete_id)
  values (pg_temp.e('f'), pg_temp.a(1))$$, '42501', null, 'nor withdraws a favourite');
select throws_ok($$delete from entry_withdrawals where event_id = pg_temp.e('f')$$, '42501', null,
  'nor forgets a withdrawal');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select promote_to_next_round(pg_temp.e('s1'), 3)$$, '42501', null,
  'a visitor does not reach the qualification');
select throws_ok($$select set_start_list(pg_temp.e('f'), '[]')$$, '42501', null, 'nor the start list');
reset role;
set local role authenticated;

-- 3. A page left open ------------------------------------------------------------------------------
select pg_temp.act_as(1);
insert into predictions (user_id, event_id, p1, p2, p3, m1)
values (pg_temp.p(1), pg_temp.e('f'), pg_temp.a(1), pg_temp.a(3), pg_temp.a(4), '11.05');
select pg_temp.act_as(9);
select set_start_list(pg_temp.e('f'), pg_temp.list('{4,5,6}'), array[pg_temp.a(1), pg_temp.a(3)]);
select pg_temp.act_as(1);
select throws_ok($$update predictions set p3 = pg_temp.a(5), m1 = '10.99' where event_id = pg_temp.e('f')$$,
  '23503', null, 'the old podium with a new third place is refused');
select is((select row(p1, p2, p3, m1)::text from predictions where event_id = pg_temp.e('f')),
  row(pg_temp.a(1), pg_temp.a(3), pg_temp.a(4), '11.05'::text)::text, 'and the podium on file does not move');
select is((select array_agg(right(athlete_id::text, 1)::int order by name) from my_podium_gaps()
           where event_id = pg_temp.e('f')), '{1,3}'::int[], 'both athletes gone are named');
select pg_temp.act_as(2);
select is_empty($$select * from my_podium_gaps() where event_id = pg_temp.e('f')$$,
  'another player reads nothing of it');
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
  values (pg_temp.p(2), pg_temp.e('f'), pg_temp.a(4), pg_temp.a(5), pg_temp.a(3))$$, '23503', null,
  'a first podium with an athlete gone is refused');
select is_empty($$select 1 from predictions where event_id = pg_temp.e('f')$$, 'and nothing is saved');

-- The admin qualifies again once the podiums have a hole: nobody comes back into them.
select pg_temp.act_as(9);
select is(promote_to_next_round(pg_temp.e('s1'), 3), 0, 'qualifying again fills no hole in a podium');

-- 4. Her file merged into a duplicate: her result and her withdrawal follow ------------------------
select lives_ok($$select admin_merge_athlete(pg_temp.a(2), pg_temp.a(8))$$, 'the duplicate is merged');
select is(promote_to_next_round(pg_temp.e('s1'), 3), 0, 'the athlete kept is not qualified either');
select is(pg_temp.gone('f'), '{1,3,8}'::int[], 'and is known to have left the final');

select * from finish();
rollback;
