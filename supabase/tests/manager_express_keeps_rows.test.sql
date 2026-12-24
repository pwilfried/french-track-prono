-- pgTAP: a published Manager express evening keeps its events, prices and picks (#2410). An event of
-- the evening is not deleted before its lock (FT100), so teams can still be saved; an athlete who
-- leaves the start list is a withdrawal (DNS): the team and its credits stay as the player saw
-- them, the player replaces them. A merge moves the duplicate's prices and picks to the athlete
-- kept. After the lock, deleting an event calls it off. A draft evening does not hold its events.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('e2410000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2410000-0000-0000-0000-000000000004', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2410000-0000-0000-0000-000000000001', 'Joueuse Garde', now()),
  ('e2410000-0000-0000-0000-000000000004', 'Admin Garde', now());
update profiles set is_admin = true where id = 'e2410000-0000-0000-0000-000000000004';

-- Two competitions, each with a sprint, a distance race and a field event, 10 days ahead.
insert into competitions (slug, name, starts_on, ends_on)
select 'garde-' || k, 'Meeting Garde ' || k, current_date + 10, current_date + 10
from unnest(array['a', 'b']) k;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'g' || right(c.slug, 1) || '-' || t.slug, t.discipline, t.gender, t.starts_at, t.starts_at
from (values
  ('100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('1500m', '1500 m', 'M', now() + interval '10 days 2 hours'),
  ('longueur', 'Saut en longueur', 'F', now() + interval '10 days 3 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug like 'garde-%';
insert into athletes (slug, name, country_code, gender)
select e.slug || '-' || n, 'Garde ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'g_-%';
-- A duplicate of the 1500 m's fourth athlete, entered nowhere.
insert into athletes (slug, name, country_code, gender)
values ('garde-doublon', 'Garde Doublon', 'FRA', 'F');
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like e.slug || '-%'
where e.slug like 'g_-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
-- A team of the competition `k`: the `n`-th entrant of each event (29 credits with n = 3, 4, 2).
create function pg_temp.team(p_k text, p_a int, p_b int, p_c int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('event_id', e.id, 'athlete_id', a.id))
  from (values ('100m', p_a), ('1500m', p_b), ('longueur', p_c)) t(slug, n)
  join events e on e.slug = 'g' || p_k || '-' || t.slug
  join athletes a on a.slug = e.slug || '-' || t.n
$$;
grant execute on function pg_temp.team(text, int, int, int) to authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
-- The start list of an event without its `n`-th entrant.
create function pg_temp.start_list_without(p_slug text, p_n int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', a.id))
  from events e join athletes a on a.slug like e.slug || '-%'
  where e.slug = p_slug and a.slug <> p_slug || '-' || p_n
$$;
grant execute on function pg_temp.start_list_without(text, int) to authenticated;

-- Evening A is published, evening B stays a draft.
create temp table evening (k text primary key, id uuid);
grant select, insert on evening to authenticated;
set local role authenticated;
select pg_temp.as_user('e2410000-0000-0000-0000-000000000004');
insert into evening select k, admin_create_express_evening('garde-' || k)
from unnest(array['a', 'b']) k;
select admin_save_express_evening(id, 30, 3, jsonb_build_array(
  pg_temp.event_prices('g' || k || '-100m'), pg_temp.event_prices('g' || k || '-1500m'),
  pg_temp.event_prices('g' || k || '-longueur')))
from evening;
select admin_publish_express_evening(id) from evening where k = 'a';

select pg_temp.as_user('e2410000-0000-0000-0000-000000000001');
select save_express_team((select id from evening where k = 'a'), pg_temp.team('a', 3, 4, 2));

-- 1. The admin deletes an event of the published evening, before its lock.
select pg_temp.as_user('e2410000-0000-0000-0000-000000000004');
select throws_ok($$select admin_delete_event('ga-longueur')$$, 'FT100', null,
  'an event of a published evening is not deleted before its lock');
reset role;
select is((select count(*)::int from express_events where evening_id = (select id from evening where k = 'a')),
  3, 'the evening keeps its three events');
set local role authenticated;
select pg_temp.as_user('e2410000-0000-0000-0000-000000000001');
select is(save_express_team((select id from evening where k = 'a'), pg_temp.team('a', 3, 4, 2)), 29,
  'the player still saves their team');

select pg_temp.as_user('e2410000-0000-0000-0000-000000000004');
select lives_ok($$select admin_delete_event('gb-longueur')$$,
  'an event of a draft evening is still deleted');

-- 2. The admin takes the picked athlete (the 100 m's third) off the start list.
select lives_ok($$select set_start_list((select id from events where slug = 'ga-100m'),
                                        pg_temp.start_list_without('ga-100m', 3))$$,
  'the start list without an athlete of the published evening is saved');
reset role;
select is((select ep.status from event_performances ep
           join events e on e.id = ep.event_id join athletes a on a.id = ep.athlete_id
           where e.slug = 'ga-100m' and a.slug = 'ga-100m-3'),
  'dns', 'the athlete who left the start list is entered as a withdrawal');
select is((select count(*)::int from express_picks
           where evening_id = (select id from evening where k = 'a')
             and user_id = 'e2410000-0000-0000-0000-000000000001'),
  3, 'the team keeps its three athletes');
select is((select t.spent - (select sum(p.price) from express_picks k
                             join express_prices p using (evening_id, event_id, athlete_id)
                             where k.evening_id = t.evening_id and k.user_id = t.user_id)
           from express_teams t
           where t.evening_id = (select id from evening where k = 'a')
             and t.user_id = 'e2410000-0000-0000-0000-000000000001')::int,
  0, 'the credits spent are those of the athletes shown');
select is((select count(*)::int from express_prices p join events e on e.id = p.event_id
           where e.slug = 'ga-100m'),
  5, 'the event keeps its five priced athletes');
set local role authenticated;
select pg_temp.as_user('e2410000-0000-0000-0000-000000000001');
select throws_ok($$select save_express_team((select id from evening where k = 'a'),
                                            pg_temp.team('a', 3, 4, 2))$$,
  'FT098', null, 'the player is asked to replace the athlete who left');
select is(save_express_team((select id from evening where k = 'a'), pg_temp.team('a', 5, 4, 2)), 23,
  'the player replaces them');

-- 3. The admin merges the picked 1500 m's fourth athlete into their duplicate.
select pg_temp.as_user('e2410000-0000-0000-0000-000000000004');
select lives_ok($$select admin_merge_athlete((select id from athletes where slug = 'ga-1500m-4'),
                                             (select id from athletes where slug = 'garde-doublon'))$$,
  'an athlete of a published evening is merged');
reset role;
select is((select a.slug from express_picks k
           join events e on e.id = k.event_id join athletes a on a.id = k.athlete_id
           where k.user_id = 'e2410000-0000-0000-0000-000000000001' and e.slug = 'ga-1500m'),
  'garde-doublon', 'the pick follows the athlete kept');
select is((select p.price from express_prices p
           join events e on e.id = p.event_id join athletes a on a.id = p.athlete_id
           where e.slug = 'ga-1500m' and a.slug = 'garde-doublon'),
  7, 'the athlete kept has the duplicate''s price');
select is((select count(*)::int from express_prices p join events e on e.id = p.event_id
           where e.slug = 'ga-1500m'),
  5, 'the event still has five priced athletes');

-- 4. Once the evening is locked, deleting an event calls it off.
set local role authenticated;
select pg_temp.as_user('e2410000-0000-0000-0000-000000000004');
select admin_update_event('ga-100m', 'final', now() - interval '10 minutes',
                          now() - interval '10 minutes', false, 'wrong time');
select lives_ok($$select admin_delete_event('ga-longueur')$$,
  'an event of a locked evening is deleted (called off)');
reset role;
select is((select count(*)::int from express_picks
           where evening_id = (select id from evening where k = 'a')),
  2, 'its picks go with it');

select * from finish();
rollback;
