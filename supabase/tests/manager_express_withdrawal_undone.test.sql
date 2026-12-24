-- pgTAP: a start-list withdrawal of a published Manager express evening (#2410) is undone by the
-- start list and does not freeze the event's time (#2420). Before the start, an event whose only
-- performances are withdrawals (DNS) still changes its time, and the evening's lock follows; an
-- athlete back on the start list is no longer a withdrawal and can be picked again. After the start,
-- the withdrawal stays. Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(11);

insert into auth.users (id, email) values
  ('e2420000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2420000-0000-0000-0000-000000000004', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2420000-0000-0000-0000-000000000001', 'Joueuse Retour', now()),
  ('e2420000-0000-0000-0000-000000000004', 'Admin Retour', now());
update profiles set is_admin = true where id = 'e2420000-0000-0000-0000-000000000004';

-- A competition with a sprint, a distance race and a field event, 10 days ahead.
insert into competitions (slug, name, starts_on, ends_on)
values ('retour-a', 'Meeting Retour', current_date + 10, current_date + 10);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, 'ra-' || t.slug, t.discipline, t.gender, t.starts_at, t.starts_at
from (values
  ('100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('1500m', '1500 m', 'M', now() + interval '10 days 2 hours'),
  ('longueur', 'Saut en longueur', 'F', now() + interval '10 days 3 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug = 'retour-a';
insert into athletes (slug, name, country_code, gender)
select e.slug || '-' || n, 'Retour ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'ra-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like e.slug || '-%'
where e.slug like 'ra-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id, 'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
-- A team: the `n`-th entrant of each event (29 credits with n = 3, 4, 2).
create function pg_temp.team(p_a int, p_b int, p_c int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('event_id', e.id, 'athlete_id', a.id))
  from (values ('100m', p_a), ('1500m', p_b), ('longueur', p_c)) t(slug, n)
  join events e on e.slug = 'ra-' || t.slug
  join athletes a on a.slug = e.slug || '-' || t.n
$$;
grant execute on function pg_temp.team(int, int, int) to authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;
-- The start list of an event without its `n`-th entrant (0: the whole list).
create function pg_temp.start_list_without(p_slug text, p_n int) returns jsonb language sql stable as $$
  select jsonb_agg(jsonb_build_object('athlete_id', a.id))
  from events e join athletes a on a.slug like e.slug || '-%'
  where e.slug = p_slug and a.slug <> p_slug || '-' || p_n
$$;
grant execute on function pg_temp.start_list_without(text, int) to authenticated;
-- The status of an athlete's performance in an event (null: none).
create function pg_temp.status_of(p_slug text, p_n int) returns text language sql stable as $$
  select ep.status from event_performances ep
  join events e on e.id = ep.event_id join athletes a on a.id = ep.athlete_id
  where e.slug = p_slug and a.slug = p_slug || '-' || p_n
$$;

create temp table evening (id uuid);
grant select, insert on evening to authenticated;
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
insert into evening select admin_create_express_evening('retour-a');
select admin_save_express_evening(id, 30, 3, jsonb_build_array(
  pg_temp.event_prices('ra-100m'), pg_temp.event_prices('ra-1500m'),
  pg_temp.event_prices('ra-longueur')))
from evening;
select admin_publish_express_evening(id) from evening;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000001');
select save_express_team((select id from evening), pg_temp.team(3, 4, 2));

-- 1. The 100 m's third athlete leaves the start list: a withdrawal, which does not freeze the time
-- of the event. Moved a day later, the 100 m is no longer the first event: the evening's lock is
-- the 1500 m's start.
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select set_start_list((select id from events where slug = 'ra-100m'),
                      pg_temp.start_list_without('ra-100m', 3));
reset role;
select is(pg_temp.status_of('ra-100m', 3), 'dns', 'the athlete who left is a withdrawal');
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select lives_ok($$select admin_update_event('ra-100m', (select round from events where slug = 'ra-100m'),
                                            now() + interval '11 days', now() + interval '11 days')$$,
  'an event whose only performances are withdrawals changes its time before the start');
reset role;
select is((select lock_at from express_evenings where id = (select id from evening)),
  (select starts_at from events where slug = 'ra-1500m'), 'the evening''s lock follows its events');

-- 2. A performance other than a withdrawal still freezes the time of the event.
insert into event_performances (event_id, athlete_id, status)
select e.id, a.id, 'dnf' from events e join athletes a on a.slug = 'ra-longueur-5'
where e.slug = 'ra-longueur';
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select throws_ok($$select admin_update_event('ra-longueur', (select round from events where slug = 'ra-longueur'),
                                             now() + interval '11 days', now() + interval '11 days')$$,
  'FT061', null, 'an event with a performance other than a withdrawal keeps its time');
reset role;
delete from event_performances ep using events e where e.id = ep.event_id and e.slug = 'ra-longueur';

-- 3. The admin puts the athlete back on the start list, before the start: no longer a withdrawal.
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select lives_ok($$select set_start_list((select id from events where slug = 'ra-100m'),
                                        pg_temp.start_list_without('ra-100m', 0))$$,
  'the athlete is put back on the start list');
reset role;
select is(pg_temp.status_of('ra-100m', 3), null, 'the athlete back on the start list is no longer a withdrawal');
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000001');
select is(save_express_team((select id from evening), pg_temp.team(3, 4, 2)), 29,
  'the player picks them again');

-- 4. A start list saved again without the athlete who left keeps them a withdrawal.
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select set_start_list((select id from events where slug = 'ra-1500m'),
                      pg_temp.start_list_without('ra-1500m', 4));
select set_start_list((select id from events where slug = 'ra-1500m'),
                      pg_temp.start_list_without('ra-1500m', 4));
reset role;
select is(pg_temp.status_of('ra-1500m', 4), 'dns', 'the athlete still off the start list stays a withdrawal');

-- 5. After the start, an athlete put back on the start list stays a withdrawal: the evening is
-- locked and the teams are scored as they were.
update events set starts_at = now() - interval '1 minute', lock_at = now() - interval '1 minute'
where slug = 'ra-1500m';
set local role authenticated;
select pg_temp.as_user('e2420000-0000-0000-0000-000000000004');
select lives_ok($$select set_start_list((select id from events where slug = 'ra-1500m'),
                                        pg_temp.start_list_without('ra-1500m', 0))$$,
  'the athlete is put back on the start list after the start');
reset role;
select is(pg_temp.status_of('ra-1500m', 4), 'dns', 'after the start, the withdrawal stays');
select is((select count(*)::int from entries en join events e on e.id = en.event_id
           where e.slug = 'ra-1500m'), 5, 'the start list has its five athletes');

select * from finish();
rollback;
