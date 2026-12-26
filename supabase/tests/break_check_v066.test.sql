-- pgTAP: the attacks of the v0.66 break check (#2298) that the database pushes back, beyond those
-- already replayed in manager_express_admin, manager_express_teams, manager_express_ranking and
-- manager_league_joker_choice. A visitor or a player never prepares an evening nor reads a draft; a
-- price is a whole number; a team is never saved on a draft, at the second of the lock, by a blocked
-- player, with a malformed list or an athlete priced for another event; nothing is written
-- directly; nobody but the creator touches the jokers of a Manager league.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('e2298000-0000-0000-0000-000000000001', 'joueuse2298@example.test'),
  ('e2298000-0000-0000-0000-000000000002', 'bloque2298@example.test'),
  ('e2298000-0000-0000-0000-000000000004', 'admin2298@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2298000-0000-0000-0000-000000000001', 'Joueuse Casse', now()),
  ('e2298000-0000-0000-0000-000000000002', 'Bloque Casse', now()),
  ('e2298000-0000-0000-0000-000000000004', 'Admin Casse', now());
update profiles set is_admin = true where id = 'e2298000-0000-0000-0000-000000000004';

insert into competitions (slug, name, starts_on, ends_on) values
  ('express-e2298', 'Meeting Casse', current_date + 10, current_date + 10);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, t.slug, t.discipline, t.gender, t.starts_at, t.starts_at - interval '5 minutes'
from (values
  ('z-100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('z-1500m', '1500 m', 'M', now() + interval '10 days 3 hours'),
  ('z-longueur', 'Saut en longueur', 'F', now() + interval '10 days 4 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug = 'express-e2298';
insert into athletes (slug, name, country_code, gender)
select 'z-' || e.slug || '-' || n, 'Casse ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 5) n where e.slug like 'z-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like 'z-' || e.slug || '-%'
where e.slug like 'z-%';

-- Each event's five entrants priced 15, 12, 10, 7 and 4 credits.
create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id,
                                         'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id
           where en.event_id = e.id) a))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to anon, authenticated;
create function pg_temp.pick(p_slug text, p_n int) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'athlete_id', a.id)
  from events e join athletes a on a.slug = 'z-' || e.slug || '-' || p_n
  where e.slug = p_slug
$$;
grant execute on function pg_temp.pick(text, int) to anon, authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

-- A published evening and a draft, both complete.
create temp table evening (published uuid, draft uuid);
grant select, insert on evening to authenticated;
grant select on evening to anon;
set local role authenticated;
select pg_temp.as_user('e2298000-0000-0000-0000-000000000004');
insert into evening values (admin_create_express_evening('express-e2298'),
                            admin_create_express_evening('express-e2298'));
select admin_save_express_evening((select published from evening), 30, 3, jsonb_build_array(
  pg_temp.event_prices('z-100m'), pg_temp.event_prices('z-1500m'),
  pg_temp.event_prices('z-longueur')));
select admin_save_express_evening((select draft from evening), 30, 3, jsonb_build_array(
  pg_temp.event_prices('z-100m'), pg_temp.event_prices('z-1500m'),
  pg_temp.event_prices('z-longueur')));
select admin_publish_express_evening((select published from evening));

-- Preparing an evening without being an admin.
reset role;
set local role anon;
select throws_ok($$select admin_create_express_evening('express-e2298')$$, '42501', null,
  'a visitor cannot create an evening');
select is((select count(*)::int from express_prices where evening_id = (select draft from evening)),
  0, 'a visitor reads no price of a draft');

reset role;
set local role authenticated;
select pg_temp.as_user('e2298000-0000-0000-0000-000000000001');
select throws_ok(
  $$select admin_save_express_evening((select draft from evening), 100, 3, '[]')$$,
  '42501', null, 'a player cannot change the settings of a draft');
select is((select count(*)::int from express_events where evening_id = (select draft from evening)),
  0, 'a player reads no event of a draft');
select is((select count(*)::int from express_prices where evening_id = (select draft from evening)),
  0, 'a player reads no price of a draft');

-- Settings out of bounds, by the admin.
select pg_temp.as_user('e2298000-0000-0000-0000-000000000004');
select throws_ok(
  $$select admin_save_express_evening((select draft from evening), 30, 3, jsonb_build_array(
      jsonb_build_object('event_id', (select id from events where slug = 'z-100m'), 'prices',
        jsonb_build_array(jsonb_build_object(
          'athlete_id', (select id from athletes where slug = 'z-z-100m-1'), 'price', '1.5')))))$$,
  '22P02', null, 'a decimal price is refused');
select throws_ok(
  $$select admin_save_express_evening((select draft from evening), 30, 3, jsonb_build_array(
      jsonb_build_object('event_id', (select id from events where slug = 'z-100m'), 'prices',
        jsonb_build_array(jsonb_build_object(
          'athlete_id', (select id from athletes where slug = 'z-z-100m-1'))))))$$,
  '23502', null, 'an empty price is refused');
select throws_ok(
  $$select admin_save_express_evening((select draft from evening), -30, 3, '[]')$$,
  '23514', null, 'negative credits are refused');

-- Building a team by a direct call.
select pg_temp.as_user('e2298000-0000-0000-0000-000000000001');
select throws_ok(
  $$select save_express_team((select draft from evening), jsonb_build_array(
      pg_temp.pick('z-100m', 4), pg_temp.pick('z-1500m', 4), pg_temp.pick('z-longueur', 4)))$$,
  'P0002', null, 'a team is not saved on a draft');
select throws_ok(
  $$select save_express_team((select published from evening), jsonb_build_object(
      'event_id', (select id from events where slug = 'z-100m')))$$,
  'FT096', null, 'a team that is not a list is refused');
select throws_ok(
  $$select save_express_team((select published from evening), jsonb_build_array(
      jsonb_build_object('event_id', 'x', 'athlete_id', 'y'), pg_temp.pick('z-1500m', 4),
      pg_temp.pick('z-longueur', 4)))$$,
  'FT096', null, 'a pick that is not an id is refused');
select throws_ok(
  $$select save_express_team((select published from evening), jsonb_build_array(
      jsonb_build_object('event_id', (select id from events where slug = 'z-100m'),
                         'athlete_id', (select id from athletes where slug = 'z-z-1500m-5')),
      pg_temp.pick('z-1500m', 4), pg_temp.pick('z-longueur', 4)))$$,
  'FT097', null, 'an athlete priced for another event of the evening is refused');
select is(save_express_team((select published from evening), jsonb_build_array(
    pg_temp.pick('z-100m', 4), pg_temp.pick('z-1500m', 4), pg_temp.pick('z-longueur', 4))),
  21, 'a team of 21 credits is saved');
select throws_ok(
  $$update express_picks set athlete_id = (select id from athletes where slug = 'z-z-100m-1')
    where user_id = 'e2298000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a pick is not changed directly');
select throws_ok(
  $$delete from express_teams where user_id = 'e2298000-0000-0000-0000-000000000001'$$,
  '42501', null, 'a team is not deleted directly');

-- A blocked player builds no team.
reset role;
update profiles set blocked_at = now() where id = 'e2298000-0000-0000-0000-000000000002';
set local role authenticated;
select pg_temp.as_user('e2298000-0000-0000-0000-000000000002');
select throws_ok(
  $$select save_express_team((select published from evening), jsonb_build_array(
      pg_temp.pick('z-100m', 4), pg_temp.pick('z-1500m', 4), pg_temp.pick('z-longueur', 4)))$$,
  'FT014', null, 'a blocked player cannot save a team');

-- At the very second of the lock, the team no longer changes.
reset role;
alter table express_evenings disable trigger trg_freeze_published_evening;
update express_evenings set lock_at = now() where id = (select published from evening);
alter table express_evenings enable trigger trg_freeze_published_evening;
set local role authenticated;
select pg_temp.as_user('e2298000-0000-0000-0000-000000000001');
select throws_ok(
  $$select save_express_team((select published from evening), jsonb_build_array(
      pg_temp.pick('z-100m', 5), pg_temp.pick('z-1500m', 4), pg_temp.pick('z-longueur', 4)))$$,
  'FT095', null, 'a team is not changed at the second of the lock');

-- The jokers of a Manager league are written by nobody directly.
select throws_ok(
  $$insert into manager_league_jokers (league_id, kind)
    select id, 'scout' from manager_leagues limit 1$$,
  '42501', null, 'a player does not add a joker to a Manager league directly');

select * from finish();
rollback;
