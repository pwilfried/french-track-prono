-- pgTAP: the admin alert of a final that locks within 24 hours with no start list, or no odds when
-- its competition plays with odds (#1284). Once per event, to the admins' devices only, never
-- when switched off (pre-production). Run with `supabase test db`. Everything is rolled back.
begin;
select plan(12);

update private.push_settings set admin_alerts = true;

insert into auth.users (id, email) values
  ('ad128400-0000-0000-0000-000000000001', 'admin-a@example.test'),
  ('ad128400-0000-0000-0000-000000000002', 'admin-b@example.test'),
  ('ad128400-0000-0000-0000-000000000003', 'player-c@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('ad128400-0000-0000-0000-000000000001', 'AdminA', now(), true),
  ('ad128400-0000-0000-0000-000000000002', 'AdminB', now(), true),
  ('ad128400-0000-0000-0000-000000000003', 'PlayerC', now(), false);
-- AdminA and PlayerC have a device; AdminB has none yet. Nobody has quiet hours.
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/admin-a', 'ad128400-0000-0000-0000-000000000001', 'k', 'a'),
  ('https://push.example.test/player-c', 'ad128400-0000-0000-0000-000000000003', 'k', 'a');
insert into reminder_settings (user_id, quiet_from, quiet_to)
select id, 0, 0 from profiles where id::text like 'ad128400-%';

insert into competitions (id, slug, name, starts_on, ends_on, odds_enabled) values
  ('ad128400-0000-0000-0000-0000000000c1', 'alert-odds-test', 'Avec cotes', current_date, current_date + 2, true),
  ('ad128400-0000-0000-0000-0000000000c2', 'alert-free-test', 'Sans cotes', current_date, current_date + 2, false);

-- e1 nothing, e2 a start list without odds, e3 both, e4 nothing but locks in 30 hours,
-- e5 a heat without a start list, e6 already locked: with odds. e7 nothing, e8 a start list:
-- without odds.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('ad128400-0000-0000-0000-0000000000e1', 'ad128400-0000-0000-0000-0000000000c1', 'e1', '100 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours'),
  ('ad128400-0000-0000-0000-0000000000e2', 'ad128400-0000-0000-0000-0000000000c1', 'e2', '200 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours'),
  ('ad128400-0000-0000-0000-0000000000e3', 'ad128400-0000-0000-0000-0000000000c1', 'e3', '400 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours'),
  ('ad128400-0000-0000-0000-0000000000e4', 'ad128400-0000-0000-0000-0000000000c1', 'e4', '800 m', 'F', 'final', now() + interval '31 hours', now() + interval '30 hours'),
  ('ad128400-0000-0000-0000-0000000000e5', 'ad128400-0000-0000-0000-0000000000c1', 'e5', '100 m', 'M', 'series', now() + interval '11 hours', now() + interval '10 hours'),
  ('ad128400-0000-0000-0000-0000000000e6', 'ad128400-0000-0000-0000-0000000000c1', 'e6', '200 m', 'M', 'final', now() + interval '1 hour', now() - interval '1 minute'),
  ('ad128400-0000-0000-0000-0000000000e7', 'ad128400-0000-0000-0000-0000000000c2', 'e7', '100 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours'),
  ('ad128400-0000-0000-0000-0000000000e8', 'ad128400-0000-0000-0000-0000000000c2', 'e8', '200 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours');
insert into entries (event_id, athlete_id)
select e.id, x.athlete_id
from (values ('ad128400-0000-0000-0000-0000000000e2'::uuid), ('ad128400-0000-0000-0000-0000000000e3'),
             ('ad128400-0000-0000-0000-0000000000e8')) e(id),
     (select athlete_id from entries where event_id = (select id from events where slug = 'f-100m')
      limit 3) x;
insert into event_odds (event_id, athlete_id, odds)
select 'ad128400-0000-0000-0000-0000000000e3', athlete_id, 2
from entries where event_id = 'ad128400-0000-0000-0000-0000000000e3';
insert into event_odds (event_id, athlete_id, odds)
values ('ad128400-0000-0000-0000-0000000000e3', null, 5);

create function pg_temp.alerts() returns table (user_id uuid, slug text, no_start_list text, no_odds text)
language sql as $$
  select d.user_id, d.payload -> 'event' ->> 'slug', d.payload ->> 'no_start_list', d.payload ->> 'no_odds'
  from private.reminder_due() d
  where d.kind = 'admin_alert' and d.ref like 'ad128400-%'
  order by 2
$$;

set local role authenticated;
select throws_ok($$select * from private.admin_alert_due()$$,
  '42501', null, 'the app cannot read the admin alerts');
reset role;

select results_eq(
  $$ select slug, no_start_list, no_odds from pg_temp.alerts() $$,
  $$ values ('e1'::text, 'true'::text, 'true'::text), ('e2', 'false', 'true'), ('e7', 'true', 'false') $$,
  'a final locking within 24 hours without a start list, or without odds when they count');
select is((select count(*)::int from pg_temp.alerts() where slug = 'e3'), 0,
  'a final with its start list and its odds is not reported');
select is((select count(*)::int from pg_temp.alerts() where slug = 'e8'), 0,
  'a final with its start list, in a competition without odds, is not reported');
select is((select count(*)::int from pg_temp.alerts() where slug = 'e4'), 0,
  'a final locking in more than 24 hours waits');
select is((select count(*)::int from pg_temp.alerts() where slug in ('e5', 'e6')), 0,
  'neither a heat nor a final already locked');
select is((select count(distinct user_id)::int from pg_temp.alerts()), 1,
  'only to the admins with a device');
select is((select distinct user_id from pg_temp.alerts()), 'ad128400-0000-0000-0000-000000000001'::uuid,
  'never to a player');
select is((select payload ->> 'competition_name' from private.reminder_due()
           where kind = 'admin_alert' and ref = 'ad128400-0000-0000-0000-0000000000e1'),
  'Avec cotes', 'the alert names the competition');

-- Sent, as the Edge Function records it.
select private.reminder_mark_sent(
  (select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
   from private.reminder_due() where kind = 'admin_alert' and ref like 'ad128400-%'));
select is((select count(*)::int from reminder_log where kind = 'admin_alert' and ref like 'ad128400-%'),
  3, 'each alert sent is recorded');
-- AdminB turns notifications on afterwards: the alerts are not sent again, to anyone.
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/admin-b', 'ad128400-0000-0000-0000-000000000002', 'k', 'a');
select is((select count(*)::int from pg_temp.alerts()), 0,
  'one alert per event: the next run of the cron sends nothing more');

-- Switched off (pre-production): a new final missing its start list is not reported.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('ad128400-0000-0000-0000-0000000000e9', 'ad128400-0000-0000-0000-0000000000c2', 'e9', '400 m', 'F', 'final', now() + interval '11 hours', now() + interval '10 hours');
update private.push_settings set admin_alerts = false;
select is((select count(*)::int from pg_temp.alerts()), 0, 'nothing when the admin alerts are off');

select * from finish();
rollback;
