-- pgTAP: the player builds a Manager express team (#2040). Only a signed-in player saves one, for a
-- published evening, before its lock: one athlete per event of the evening, priced by the admin,
-- not withdrawn, within the evening's credits (read from the evening: 50 credits and 5 events are
-- refused at 51). One team per player and per evening. A visitor reads no team; another player's
-- team is read only after the lock, and only by a player who shares a league. A blocked player's
-- team is read by no one else (#2411).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(26);

insert into auth.users (id, email) values
  ('e2040000-0000-0000-0000-000000000001', 'joueuse@example.test'),
  ('e2040000-0000-0000-0000-000000000002', 'amie@example.test'),
  ('e2040000-0000-0000-0000-000000000003', 'inconnu@example.test'),
  ('e2040000-0000-0000-0000-000000000004', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('e2040000-0000-0000-0000-000000000001', 'Joueuse Express', now()),
  ('e2040000-0000-0000-0000-000000000002', 'Amie Express', now()),
  ('e2040000-0000-0000-0000-000000000003', 'Inconnu Express', now()),
  ('e2040000-0000-0000-0000-000000000004', 'Admin Express', now());
update profiles set is_admin = true where id = 'e2040000-0000-0000-0000-000000000004';
-- The player and her friend share a league; the third player shares none with her.
insert into leagues (id, name, owner_id) values
  ('e2040000-0000-0000-0000-0000000000aa', 'Ligue Express', 'e2040000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id) values
  ('e2040000-0000-0000-0000-0000000000aa', 'e2040000-0000-0000-0000-000000000001'),
  ('e2040000-0000-0000-0000-0000000000aa', 'e2040000-0000-0000-0000-000000000002')
on conflict do nothing;

insert into competitions (slug, name, starts_on, ends_on) values
  ('express-e2040', 'Meeting Express', current_date + 10, current_date + 10);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, t.slug, t.discipline, t.gender, t.starts_at, t.starts_at - interval '5 minutes'
from (values
  ('y-100m', '100 m', 'F', now() + interval '10 days 1 hour'),
  ('y-200m', '200 m', 'F', now() + interval '10 days 2 hours'),
  ('y-1500m', '1500 m', 'M', now() + interval '10 days 3 hours'),
  ('y-longueur', 'Saut en longueur', 'F', now() + interval '10 days 4 hours'),
  ('y-poids', 'Lancer du poids', 'M', now() + interval '10 days 5 hours'))
  as t(slug, discipline, gender, starts_at)
cross join competitions c where c.slug = 'express-e2040';
-- Six entrants per event; the admin prices the first five: 15, 12, 10, 7 and 4 credits.
insert into athletes (slug, name, country_code, gender)
select 'y-' || e.slug || '-' || n, 'Express ' || e.slug || ' ' || n, 'FRA', 'F'
from events e, generate_series(1, 6) n where e.slug like 'y-%';
insert into entries (event_id, athlete_id)
select e.id, a.id from events e join athletes a on a.slug like 'y-' || e.slug || '-%'
where e.slug like 'y-%';

create function pg_temp.event_prices(p_slug text) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'prices',
    (select jsonb_agg(jsonb_build_object('athlete_id', a.id,
                                         'price', (array[15, 12, 10, 7, 4])[a.n]))
     from (select a.id, row_number() over (order by a.slug) as n
           from entries en join athletes a on a.id = en.athlete_id
           where en.event_id = e.id) a
     where a.n <= 5))
  from events e where e.slug = p_slug
$$;
grant execute on function pg_temp.event_prices(text) to authenticated;
-- The `n`-th entrant of an event, as a pick of a team.
create function pg_temp.pick(p_slug text, p_n int) returns jsonb language sql stable as $$
  select jsonb_build_object('event_id', e.id, 'athlete_id', a.id)
  from events e join athletes a on a.slug = 'y-' || e.slug || '-' || p_n
  where e.slug = p_slug
$$;
grant execute on function pg_temp.pick(text, int) to anon, authenticated;
create function pg_temp.as_user(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.as_user(text) to authenticated;

-- Two evenings published by the admin: 30 credits and 3 events, 50 credits and 5 events.
create temp table evening (three uuid, five uuid);
grant select, insert on evening to authenticated;
grant select on evening to anon;
set local role authenticated;
select pg_temp.as_user('e2040000-0000-0000-0000-000000000004');
insert into evening values (admin_create_express_evening('express-e2040'),
                            admin_create_express_evening('express-e2040'));
select admin_save_express_evening((select three from evening), 30, 3, jsonb_build_array(
  pg_temp.event_prices('y-100m'), pg_temp.event_prices('y-1500m'),
  pg_temp.event_prices('y-longueur')));
select admin_save_express_evening((select five from evening), 50, 5, jsonb_build_array(
  pg_temp.event_prices('y-100m'), pg_temp.event_prices('y-200m'), pg_temp.event_prices('y-1500m'),
  pg_temp.event_prices('y-longueur'), pg_temp.event_prices('y-poids')));
select admin_publish_express_evening((select three from evening));
select admin_publish_express_evening((select five from evening));

-- The 100 m's fifth athlete withdraws before the lock.
reset role;
insert into event_performances (event_id, athlete_id, status)
select e.id, a.id, 'dns' from events e join athletes a on a.slug = 'y-y-100m-5'
where e.slug = 'y-100m';

-- A visitor.
set local role anon;
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 3), pg_temp.pick('y-1500m', 2), pg_temp.pick('y-longueur', 4)))$$,
  '42501', null, 'a visitor cannot save a team');
select is((select count(*)::int from express_prices where evening_id = (select three from evening)),
  15, 'a visitor reads the prices of the evening');
select throws_ok($$select count(*) from express_teams$$, '42501', null,
  'a visitor reads no team');
select throws_ok($$select count(*) from express_picks$$, '42501', null,
  'a visitor reads no pick');

reset role;
set local role authenticated;
select pg_temp.as_user('e2040000-0000-0000-0000-000000000001');

select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 1), pg_temp.pick('y-1500m', 1), pg_temp.pick('y-longueur', 3)))$$,
  'FT099', null, 'a team of 40 credits is refused on a 30-credit evening');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 3), pg_temp.pick('y-100m', 4), pg_temp.pick('y-longueur', 4)))$$,
  'FT096', null, 'two athletes of the same event are refused');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 3), pg_temp.pick('y-1500m', 2)))$$,
  'FT096', null, 'a team short of an event is refused');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 3), pg_temp.pick('y-200m', 2), pg_temp.pick('y-longueur', 4)))$$,
  'FT096', null, 'an event outside the evening is refused');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 6), pg_temp.pick('y-1500m', 2), pg_temp.pick('y-longueur', 4)))$$,
  'FT097', null, 'an entrant the admin did not price is refused');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 5), pg_temp.pick('y-1500m', 2), pg_temp.pick('y-longueur', 4)))$$,
  'FT098', null, 'an athlete who withdrew before the lock is refused');
select throws_ok(
  $$insert into express_teams (evening_id, user_id, spent)
    values ((select three from evening), 'e2040000-0000-0000-0000-000000000001', 0)$$,
  '42501', null, 'a team is not written directly');

select is(save_express_team((select three from evening), jsonb_build_array(
    pg_temp.pick('y-100m', 1), pg_temp.pick('y-1500m', 3), pg_temp.pick('y-longueur', 5))),
  29, 'a team of 29 credits is saved, and the credits spent are returned');
select is(save_express_team((select three from evening), jsonb_build_array(
    pg_temp.pick('y-100m', 3), pg_temp.pick('y-1500m', 2), pg_temp.pick('y-longueur', 4))),
  29, 'the team is changed before the lock');
select is((select count(*)::int || ' ' || min(spent) from express_teams
           where evening_id = (select three from evening)), '1 29',
  'one team per player and per evening');
select is((select count(*)::int from express_picks p join athletes a on a.id = p.athlete_id
           where p.evening_id = (select three from evening)
             and a.slug in ('y-y-100m-3', 'y-y-1500m-2', 'y-y-longueur-4')), 3,
  'the new team replaces the old one');

-- The evening's own settings: 5 events and 50 credits.
select throws_ok(
  $$select save_express_team((select five from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 1), pg_temp.pick('y-200m', 1), pg_temp.pick('y-1500m', 3),
      pg_temp.pick('y-longueur', 4), pg_temp.pick('y-poids', 5)))$$,
  'FT099', null, 'a team of 51 credits is refused on a 50-credit evening');
select is(save_express_team((select five from evening), jsonb_build_array(
    pg_temp.pick('y-100m', 1), pg_temp.pick('y-200m', 1), pg_temp.pick('y-1500m', 2),
    pg_temp.pick('y-longueur', 5), pg_temp.pick('y-poids', 5))),
  50, 'a team of 5 athletes for 50 credits is saved');

-- Before the lock, even a friend does not read the team.
select pg_temp.as_user('e2040000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_picks where evening_id = (select three from evening)),
  0, 'before the lock, a friend does not read the team');
select is(save_express_team((select three from evening), jsonb_build_array(
    pg_temp.pick('y-100m', 4), pg_temp.pick('y-1500m', 4), pg_temp.pick('y-longueur', 4))),
  21, 'the same athletes are open to every player');
select is((select count(*)::int from express_teams where evening_id = (select three from evening)),
  1, 'a player reads their own team only');

-- The evening locks (its first event starts): the trigger is set aside to move the lock.
reset role;
alter table express_evenings disable trigger trg_freeze_published_evening;
update express_evenings set lock_at = now() - interval '1 minute'
where id = (select three from evening);
alter table express_evenings enable trigger trg_freeze_published_evening;
set local role authenticated;

select pg_temp.as_user('e2040000-0000-0000-0000-000000000001');
select throws_ok(
  $$select save_express_team((select three from evening), jsonb_build_array(
      pg_temp.pick('y-100m', 4), pg_temp.pick('y-1500m', 4), pg_temp.pick('y-longueur', 4)))$$,
  'FT095', null, 'a team is not changed after the lock');

select pg_temp.as_user('e2040000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_picks where evening_id = (select three from evening)
             and user_id = 'e2040000-0000-0000-0000-000000000001'),
  3, 'after the lock, a player of a common league reads the team');
select pg_temp.as_user('e2040000-0000-0000-0000-000000000003');
select is((select count(*)::int from express_picks where evening_id = (select three from evening)),
  0, 'after the lock, a player without a common league does not read the team');

-- #2411: once blocked, the player's team is no longer read by a league mate; they still read it.
reset role;
update profiles set blocked_at = now() where id = 'e2040000-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.as_user('e2040000-0000-0000-0000-000000000002');
select is((select count(*)::int from express_picks where evening_id = (select three from evening)
             and user_id = 'e2040000-0000-0000-0000-000000000001'),
  0, 'after the lock, a league mate reads no pick of a blocked player');
select is((select count(*)::int from express_teams where evening_id = (select three from evening)
             and user_id = 'e2040000-0000-0000-0000-000000000001'),
  0, 'after the lock, a league mate reads no team of a blocked player');
select pg_temp.as_user('e2040000-0000-0000-0000-000000000001');
select is((select count(*)::int from express_picks where evening_id = (select three from evening)
             and user_id = 'e2040000-0000-0000-0000-000000000001'),
  3, 'a blocked player still reads their own team');

select * from finish();
rollback;
