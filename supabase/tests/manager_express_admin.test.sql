-- pgTAP: the admin prepares a Manager express evening (#2039). Only an admin creates, saves or
-- publishes one; the settings are bounded; publishing refuses an evening that is incomplete, without
-- a sprint, a distance race and a field event (with 3 events), with an event short of priced
-- athletes, without real choices or too late; once published, nothing changes and everyone reads it.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(25);

insert into auth.users (id, email) values
  ('e2039000-0000-0000-0000-000000000001', 'player@example.test'),
  ('e2039000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2039000-0000-0000-0000-000000000001', 'Joueur Express', now()),
  ('e2039000-0000-0000-0000-000000000002', 'Admin Express', now());
update profiles set is_admin = true where id = 'e2039000-0000-0000-0000-000000000002';

insert into competitions (slug, name, starts_on, ends_on) values
  ('express-e2039', 'Meeting Express', current_date + 10, current_date + 10),
  ('express-e2039-autre', 'Autre Meeting', current_date + 10, current_date + 10),
  ('express-e2039-passe', 'Meeting Commencé', current_date, current_date);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, t.slug, t.discipline, t.gender, t.starts_at, t.starts_at - interval '5 minutes'
from (values
  ('express-e2039', 'x-100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('express-e2039', 'x-200m', '200 m', 'F', now() + interval '10 days 2 hours'),
  ('express-e2039', 'x-1500m', '1500 m', 'M', now() + interval '10 days 3 hours'),
  ('express-e2039', 'x-longueur', 'Saut en longueur', 'F', now() + interval '10 days 4 hours'),
  ('express-e2039-autre', 'x-autre-100m', '100 m', 'M', now() + interval '10 days'),
  ('express-e2039-passe', 'x-passe-100m', '100 m', 'M', now() - interval '1 hour'),
  ('express-e2039-passe', 'x-passe-1500m', '1500 m', 'M', now() + interval '1 hour'),
  ('express-e2039-passe', 'x-passe-poids', 'Lancer du poids', 'M', now() + interval '2 hours'))
  as t(competition, slug, discipline, gender, starts_at)
join competitions c on c.slug = t.competition;
-- Seven entrants per event.
insert into athletes (slug, name, country_code, gender)
select 'x-' || e.slug || '-' || n, 'Express ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 7) n where e.slug like 'x-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like 'x-' || e.slug || '-%'
where e.slug like 'x-%';

-- One event of the evening with its first `p_count` entrants, priced from `p_prices` in turn.
create function pg_temp.event_prices(p_slug text, p_count int, p_prices int[]) returns jsonb
language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices', coalesce(
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id,
                                         'price', p_prices[1 + (a.n - 1) % cardinality(p_prices)]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id
           where en.event_id = e.id) a
     where a.n <= p_count), '[]'))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text, int, int[]) to authenticated;

create function pg_temp.as_user(p_user text, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.as_user(text, text) to authenticated;

create temp table evening (id uuid, late uuid);
grant select, insert, update on evening to authenticated;
grant select on evening to anon;

set local role authenticated;
select pg_temp.as_user('e2039000-0000-0000-0000-000000000001', 'aal2');

select throws_ok(
  $$select admin_create_express_evening('express-e2039')$$,
  '42501', null, 'a player cannot create an evening');

select pg_temp.as_user('e2039000-0000-0000-0000-000000000002', 'aal1');
select throws_ok(
  $$select admin_create_express_evening('express-e2039')$$,
  '42501', null, 'an admin without the second factor cannot create an evening');

select pg_temp.as_user('e2039000-0000-0000-0000-000000000002', 'aal2');
insert into evening (id) select admin_create_express_evening('express-e2039');

select is(
  (select (budget, event_count, published_at)::text from express_evenings
   where id = (select id from evening where id is not null)),
  '(30,3,)', 'a new evening starts with 30 credits, 3 events, unpublished');

select throws_ok(
  $$insert into express_evenings (competition_id)
    select id from competitions where slug = 'express-e2039'$$,
  '42501', null, 'even an admin does not write the tables directly');

select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 4, 3, '[]')$$,
  '23514', null, 'fewer than 5 credits are refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 6, '[]')$$,
  '23514', null, 'more than 5 events are refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
      pg_temp.event_prices('x-100m', 5, '{10}'), pg_temp.event_prices('x-1500m', 5, '{10}'),
      pg_temp.event_prices('x-longueur', 5, '{10}'), pg_temp.event_prices('x-200m', 5, '{10}')))$$,
  'FT091', null, 'more events than the evening has are refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
      pg_temp.event_prices('x-autre-100m', 5, '{10}')))$$,
  'FT091', null, 'an event of another competition is refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
      pg_temp.event_prices('x-100m', 7, '{10}')))$$,
  'FT092', null, 'a seventh athlete in an event is refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
      jsonb_build_object('event_id', (select id from events where slug = 'x-100m'),
        'prices', jsonb_build_array(jsonb_build_object('athlete_id',
          (select id from athletes where slug = 'x-x-200m-1'), 'price', 10)))))$$,
  'FT092', null, 'an athlete not entered in the event is refused');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
      pg_temp.event_prices('x-100m', 5, '{0}')))$$,
  '23514', null, 'a price under 1 credit is refused');

-- Incomplete drafts are saved; publishing refuses them.
select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
  pg_temp.event_prices('x-100m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-1500m', 5, '{15,12,10,7,4}')));
select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  'FT091', null, 'an evening short of events is not published');

select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
  pg_temp.event_prices('x-100m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-200m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-longueur', 5, '{15,12,10,7,4}')));
select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  'FT091', null, 'with 3 events, an evening without a distance race is not published');

select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
  pg_temp.event_prices('x-100m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-1500m', 4, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-longueur', 5, '{15,12,10,7,4}')));
select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  'FT092', null, 'an event with 4 priced athletes is not published');

select admin_save_express_evening((select id from evening where id is not null), 30, 3, jsonb_build_array(
  pg_temp.event_prices('x-100m', 5, '{1}'),
  pg_temp.event_prices('x-1500m', 6, '{1}'),
  pg_temp.event_prices('x-longueur', 5, '{1}')));
select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  'FT093', null, 'an evening where every team fits the credits is not published');

-- With 4 events the admin picks freely: two sprints, a distance race, a jump.
select admin_save_express_evening((select id from evening where id is not null), 40, 4, jsonb_build_array(
  pg_temp.event_prices('x-100m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-200m', 5, '{15,12,10,7,4}'),
  pg_temp.event_prices('x-1500m', 6, '{15,12,10,7,4,3}'),
  pg_temp.event_prices('x-longueur', 5, '{15,12,10,7,4}')));

select pg_temp.as_user('e2039000-0000-0000-0000-000000000001', 'aal2');
select is((select count(*)::int from express_prices where evening_id = (select id from evening where id is not null)),
  0, 'a player does not read a draft');
select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  '42501', null, 'a player cannot publish an evening');

select pg_temp.as_user('e2039000-0000-0000-0000-000000000002', 'aal2');
select is(admin_publish_express_evening((select id from evening where id is not null)),
  (select starts_at from events where slug = 'x-100m'),
  'the evening is published, locked at the start of its first event');

select throws_ok($$select admin_publish_express_evening((select id from evening where id is not null))$$,
  'FT090', null, 'a published evening is not published twice');
select throws_ok(
  $$select admin_save_express_evening((select id from evening where id is not null), 40, 4, jsonb_build_array(
      pg_temp.event_prices('x-100m', 5, '{1}'), pg_temp.event_prices('x-200m', 5, '{1}'),
      pg_temp.event_prices('x-1500m', 5, '{1}'), pg_temp.event_prices('x-longueur', 5, '{1}')))$$,
  'FT090', null, 'the prices of a published evening no longer change');

-- Too late: the first event has started.
insert into evening (late) select admin_create_express_evening('express-e2039-passe');
select admin_save_express_evening((select late from evening where late is not null), 30, 3,
  jsonb_build_array(
    pg_temp.event_prices('x-passe-100m', 5, '{15,12,10,7,4}'),
    pg_temp.event_prices('x-passe-1500m', 5, '{15,12,10,7,4}'),
    pg_temp.event_prices('x-passe-poids', 5, '{15,12,10,7,4}')));
select throws_ok(
  $$select admin_publish_express_evening((select late from evening where late is not null))$$,
  'FT094', null, 'an evening whose first event has started is not published');

reset role;
set local role anon;
select is(
  (select count(*)::int from express_prices where evening_id = (select id from evening where id is not null)),
  21, 'a visitor reads the prices of a published evening');
select is(
  (select count(*)::int from express_evenings where id = (select late from evening where late is not null)),
  0, 'a visitor does not read a draft');

-- Even the owner of the tables (the service key, a later function) cannot change a published
-- evening: the trigger refuses it.
reset role;
select throws_ok(
  $$update express_prices set price = 1 where evening_id = (select id from evening where id is not null)$$,
  'FT090', null, 'a direct change of a published price is refused');
select throws_ok(
  $$update express_evenings set budget = 100 where id = (select id from evening where id is not null)$$,
  'FT090', null, 'a direct change of the settings of a published evening is refused');

select * from finish();
rollback;
