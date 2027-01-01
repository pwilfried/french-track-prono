-- pgTAP: the attacks of the v0.77.7 break check (#3193). The admin reads « ce résultat ne la change
-- pas » about the next start list (#3192): true of a first result, of a correction, of an athlete
-- who did not start, and of a round whose next one is not chosen. Rolled back at the end.
begin;
select plan(10);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a3193000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3193000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(p_slug text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'casse3193-' || p_slug
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- The start list of the final, and who is known to have left it.
create function pg_temp.final_list() returns text language sql stable security definer as $$
  select coalesce((select string_agg(right(athlete_id::text, 1), ',' order by athlete_id)
                   from public.entries where event_id = pg_temp.e('f')), '') || ' / '
    || (select count(*) from public.entry_withdrawals where event_id = pg_temp.e('f'))
$$;
-- The sheet of a round: athletes in the order of their places, then one who did not start.
create function pg_temp.sheet(p_slug text, p_order int[], p_dns int default null) returns void
language sql as $$
  select public.admin_set_performances(pg_temp.e(p_slug), (
    select jsonb_agg(line) from (
      select jsonb_build_object('athlete_id', pg_temp.a(x), 'status', 'ok', 'place', n) as line
      from unnest(p_order) with ordinality as o(x, n)
      union all
      select jsonb_build_object('athlete_id', pg_temp.a(p_dns), 'status', 'dns', 'place', null)
      where p_dns is not null) lines))
$$;
grant execute on function pg_temp.p(int), pg_temp.a(int), pg_temp.e(text), pg_temp.act_as(int),
  pg_temp.final_list(), pg_temp.sheet(text, int[], int) to authenticated, anon;

-- 1 plays, 9 is the admin. Both semi-finals are run; the final already has athletes of each.
insert into auth.users (id, email)
select pg_temp.p(n), 'casse3193-' || n || '@example.test' from unnest(array[1, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  (pg_temp.p(1), 'Cassetour3193', now(), false), (pg_temp.p(9), 'Casseadmin3193', now(), true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'casse3193-' || n, 'Cassetour ' || n, 'FRA', 'F' from generate_series(1, 6) n;
insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
select 'casse3193', 'Casse Tour', d - 1, d + 2, false
from (select (now() at time zone 'Europe/Paris')::date as d) t;
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'casse3193-' || x.slug, '100 m', 'F', x.round, x.at, x.at
from (values ('s1', 'semi', now() - interval '3 hours'),
             ('s2', 'semi', now() - interval '2 hours'),
             ('f', 'final', now() + interval '1 day')) as x(slug, round, at), competitions c
where c.slug = 'casse3193';
insert into entries (event_id, athlete_id)
select pg_temp.e(x.slug), pg_temp.a(n)
from (values ('s1', 1, 3), ('s2', 4, 6)) as x(slug, lo, hi), lateral generate_series(x.lo, x.hi) n;
insert into entries (event_id, athlete_id) values
  (pg_temp.e('f'), pg_temp.a(1)), (pg_temp.e('f'), pg_temp.a(4));

set local role authenticated;
select pg_temp.act_as(9);
select admin_set_next_round('casse3193-s1', 'casse3193-f');

select lives_ok($$select pg_temp.sheet('s1', '{2,3,1}')$$, 'the first result of a semi-final is saved');
select is(pg_temp.final_list(), '1,4 / 0', 'and the list of the final does not change');
select lives_ok($$select pg_temp.sheet('s1', '{3,1,2}')$$, 'its correction is saved');
select is(pg_temp.final_list(), '1,4 / 0', 'and does not change the list either');
select lives_ok($$select pg_temp.sheet('s1', '{3,2}', 1)$$, 'a finalist did not start the semi-final');
select is(pg_temp.final_list(), '1,4 / 0', 'she stays on the list: the admin has to check it');
select lives_ok($$select pg_temp.sheet('s2', '{4,5,6}')$$, 'a round with no next one chosen is saved');
select is(pg_temp.final_list(), '1,4 / 0', 'and sends nobody to the final');

select pg_temp.act_as(1);
select throws_ok($$select pg_temp.sheet('s1', '{1,2,3}')$$, '42501', null, 'a player saves no result');
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select pg_temp.sheet('s1', '{1,2,3}')$$, '42501', null, 'nor does a visitor');
reset role;

select * from finish();
rollback;
