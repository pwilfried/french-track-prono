-- pgTAP: the lock of a published Manager express evening follows its events (#2409). An event moved
-- earlier, into the past, closes the evening at once; a competition shifted later moves the lock to
-- its new first start; a result entered before the lock closes the evening, a withdrawal does not.
-- A lock that has passed never moves later, and the settings, events and prices stay frozen.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('e2409000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2409000-0000-0000-0000-000000000004', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2409000-0000-0000-0000-000000000001', 'Joueuse Verrou', now()),
  ('e2409000-0000-0000-0000-000000000004', 'Admin Verrou', now());
update profiles set is_admin = true where id = 'e2409000-0000-0000-0000-000000000004';

-- Three competitions, each with a sprint, a distance race and a field event, 10 days ahead.
insert into competitions (slug, name, starts_on, ends_on)
select 'verrou-' || k, 'Meeting Verrou ' || k, current_date + 10, current_date + 10
from unnest(array['a', 'b', 'c']) k;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'v' || right(c.slug, 1) || '-' || t.slug, t.discipline, t.gender, t.starts_at, t.starts_at
from (values
  ('100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('1500m', '1500 m', 'M', now() + interval '10 days 2 hours'),
  ('longueur', 'Saut en longueur', 'F', now() + interval '10 days 3 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug like 'verrou-%';
insert into athletes (slug, name, country_code, gender)
select e.slug || '-' || n, 'Verrou ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'v_-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like e.slug || '-%'
where e.slug like 'v_-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
-- A team of the competition `k`: the `n`-th entrant of each event (26 credits with n = 3, 4, 2).
create function pg_temp.team(p_k text, p_a int, p_b int, p_c int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('event_id', e.id, 'athlete_id', a.id))
  from (values ('100m', p_a), ('1500m', p_b), ('longueur', p_c)) t(slug, n)
  join events e on e.slug = 'v' || p_k || '-' || t.slug
  join athletes a on a.slug = e.slug || '-' || t.n
$$;
grant execute on function pg_temp.team(text, int, int, int) to authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
create function pg_temp.lock_of(p_evening uuid) returns timestamptz language sql stable as $$
  select lock_at from express_evenings where id = p_evening
$$;

-- One published evening per competition.
create temp table evening (k text primary key, id uuid);
grant select, insert on evening to authenticated;
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
insert into evening select k, admin_create_express_evening('verrou-' || k)
from unnest(array['a', 'b', 'c']) k;
select admin_save_express_evening(id, 30, 3, jsonb_build_array(
  pg_temp.event_prices('v' || k || '-100m'), pg_temp.event_prices('v' || k || '-1500m'),
  pg_temp.event_prices('v' || k || '-longueur')))
from evening;
select admin_publish_express_evening(id) from evening;

-- The player saves a team on each evening before anything moves.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000001');
select save_express_team(id, pg_temp.team(k, 3, 4, 2)) from evening;

-- A: the admin corrects the 100 m, it started 10 minutes ago.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_update_event('va-100m', 'final', now() - interval '10 minutes',
                          now() - interval '10 minutes', false, 'wrong time');
reset role;
select ok(pg_temp.lock_of((select id from evening where k = 'a')) <= now(),
  'an event moved into the past closes its evening at once');
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'a'),
                                            pg_temp.team('a', 2, 4, 3))$$,
  'FT095', null, 'a team is refused once the first event, moved earlier, has started');

-- B: the admin shifts the whole competition 2 days later.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_shift_competition_events('verrou-b', 2);
reset role;
select is(pg_temp.lock_of((select id from evening where k = 'b')),
  (select starts_at from events where slug = 'vb-100m'),
  'an evening shifted later locks at its new first start');
select ok(pg_temp.lock_of((select id from evening where k = 'b')) > now() + interval '11 days',
  'the shifted lock is two days later than the publication one');
-- Moving the first event after the second one: the lock is the new first start.
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_update_event('vb-100m', 'final', now() + interval '20 days', now() + interval '20 days');
reset role;
select is(pg_temp.lock_of((select id from evening where k = 'b')),
  (select starts_at from events where slug = 'vb-1500m'),
  'the lock is the start of whichever event now comes first');
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000001');
select lives_ok($$select save_express_team((select id from evening where k = 'b'),
                                           pg_temp.team('b', 2, 4, 3))$$,
  'a team is still saved before the new lock');

-- C: a withdrawal entered before the start leaves the evening open.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_set_performances((select id from events where slug = 'vc-100m'),
  jsonb_build_array(jsonb_build_object('athlete_id', (select id from athletes where slug = 'vc-100m-5'),
                                       'status', 'dns')));
reset role;
select ok(pg_temp.lock_of((select id from evening where k = 'c')) > now(),
  'a withdrawal entered before the start leaves the evening open');
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000001');
select lives_ok($$select save_express_team((select id from evening where k = 'c'),
                                           pg_temp.team('c', 2, 4, 3))$$,
  'a team is still saved after a withdrawal');

-- C: a result of the 1500 m entered before the lock closes the evening.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_set_performances((select id from events where slug = 'vc-1500m'),
  (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'status', 'ok', 'place', n))
   from generate_series(1, 3) n join athletes a on a.slug = 'vc-1500m-' || n));
reset role;
select ok(pg_temp.lock_of((select id from evening where k = 'c')) <= now(),
  'a result entered before the lock closes the evening');
set local role authenticated;
select pg_temp.as_user('e2409000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'c'),
                                            pg_temp.team('c', 3, 4, 2))$$,
  'FT095', null, 'a team is refused once a result of the evening is known');

-- A: a passed lock never moves later, even when the event is moved back to the future.
select pg_temp.as_user('e2409000-0000-0000-0000-000000000004');
select admin_update_event('va-100m', 'final', now() + interval '10 days',
                          now() + interval '10 days', true, 'back to the right day');
reset role;
select ok(pg_temp.lock_of((select id from evening where k = 'a')) <= now(),
  'a lock that has passed stays passed');

-- The frozen settings stay frozen.
select throws_ok($$update express_evenings set budget = 40 where id = (select id from evening where k = 'b')$$,
  'FT090', null, 'the credits of a published evening do not change');
select throws_ok($$update express_prices set price = 1 where evening_id = (select id from evening where k = 'b')$$,
  'FT090', null, 'the prices of a published evening do not change');

select * from finish();
rollback;
