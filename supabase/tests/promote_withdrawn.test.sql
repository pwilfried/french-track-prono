-- pgTAP (#3169): qualifying a round again does not put back an athlete the admin took off the start
-- list of the next one, predicted or not; the start list itself does. Rolled back at the end.
begin;
select plan(11);

create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3169000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(p_slug text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'retour3169-' || p_slug
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', 'a3169000-0000-0000-0000-00000000000' || n, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.list(p_ns int[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n), 'season_best', '')) from unnest(p_ns) n
$$;
-- Who is on the start list of the final, by number.
create function pg_temp.finalists() returns int[] language sql stable security definer as $$
  select array_agg(right(athlete_id::text, 1)::int order by athlete_id)
  from public.entries where event_id = pg_temp.e('final')
$$;
grant execute on function pg_temp.a(int), pg_temp.e(text), pg_temp.act_as(int), pg_temp.list(int[]),
  pg_temp.finalists() to authenticated;

-- 1 plays, 9 is the admin.
insert into auth.users (id, email)
select ('a3169000-0000-0000-0000-00000000000' || n)::uuid, 'retour3169-' || n || '@example.test'
from unnest(array[1, 9]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('a3169000-0000-0000-0000-000000000001', 'Retour3169', now(), false),
  ('a3169000-0000-0000-0000-000000000009', 'Retouradmin3169', now(), true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'retour3169-' || n, 'Retour ' || n, 'FRA', 'F' from generate_series(1, 5) n;
insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
select 'retour3169', 'Retour', d - 1, d + 2, false
from (select (now() at time zone 'Europe/Paris')::date as d) t;
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'retour3169-' || x.round, '100 m', 'F', x.round, x.at, x.at
from (values ('semi', now() - interval '3 hours'), ('final', now() + interval '1 day')) as x(round, at),
  competitions c where c.slug = 'retour3169';
insert into entries (event_id, athlete_id) select pg_temp.e('semi'), pg_temp.a(n) from generate_series(1, 5) n;
insert into results (event_id, athlete_id, rank) select pg_temp.e('semi'), pg_temp.a(n), n from generate_series(1, 5) n;

-- Before any prediction.
set local role authenticated;
select pg_temp.act_as(9);
select is(promote_to_next_round(pg_temp.e('semi'), 4), 4, 'the first four qualify');
select set_start_list(pg_temp.e('final'), pg_temp.list('{1,2,3}'));
select is(promote_to_next_round(pg_temp.e('semi'), 4), 0,
  'qualifying again puts back nobody the admin took off before any prediction');
select is(pg_temp.finalists(), '{1,2,3}'::int[], 'the start list stays as the admin left it');

-- Once predicted.
select pg_temp.act_as(1);
insert into predictions (user_id, event_id, p1, p2, p3) values ('a3169000-0000-0000-0000-000000000001',
  pg_temp.e('final'), pg_temp.a(1), pg_temp.a(2), pg_temp.a(3));
select pg_temp.act_as(9);
select set_start_list(pg_temp.e('final'), pg_temp.list('{1,3}'), array[pg_temp.a(2)]);
select is(promote_to_next_round(pg_temp.e('semi'), 2), 0, 'nor an athlete predicted, taken off once confirmed');
select is(pg_temp.finalists(), '{1,3}'::int[], 'she is not back in the final');
select is((select count(*)::int from entry_withdrawals
           where event_id = pg_temp.e('final') and athlete_id = pg_temp.a(2)), 1, 'her withdrawal is kept');
select is(promote_to_next_round(pg_temp.e('semi'), 5), 1, 'the next of the round still qualifies');
select is(pg_temp.finalists(), '{1,3,5}'::int[], 'alone');

-- By hand.
select lives_ok($$select set_start_list(pg_temp.e('final'), pg_temp.list('{1,2,3,5}'))$$,
  'the admin puts her back by hand');
select is(pg_temp.finalists(), '{1,2,3,5}'::int[], 'she runs the final again');

-- A start list no round leads to keeps no trace of a correction before any prediction.
select set_start_list(pg_temp.e('semi'), pg_temp.list('{1,2,3,4,5}') || (
  select jsonb_build_array(jsonb_build_object('athlete_id', id, 'season_best', ''))
  from athletes where slug not like 'retour3169-%' and gender = 'F' order by id limit 1));
select set_start_list(pg_temp.e('semi'), pg_temp.list('{1,2,3,4,5}'));
select is((select count(*)::int from entry_withdrawals where event_id = pg_temp.e('semi')), 0,
  'a list typed by hand is corrected without a withdrawal');

select * from finish();
rollback;
