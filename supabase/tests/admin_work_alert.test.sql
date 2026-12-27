-- pgTAP: the grouped alerts of the admins (#2301): the results left to enter the morning after an
-- evening, and the reports that wait. One message for all of them, to the admins' devices only,
-- never between 23:00 and 8:00 in Paris, with numbers and nothing else (a locked screen shows it).
-- The runs are played in July 2001: no seeded event is locked by then.
-- Run with `supabase test db`. Everything is rolled back.
begin;
select plan(25);

update private.push_settings set admin_alerts = true;
delete from league_reports;
delete from moment_reaction_reports;
delete from pseudo_reports;

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('23010000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
-- 1 and 2 admins with a device, 3 an admin without, 4 a player with a device, 5 a blocked admin
-- with a device, 6 a player who is reported.
insert into auth.users (id, email)
select pg_temp.p(n), 'work' || n || '-2301@example.test' from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, blocked_at)
select pg_temp.p(n), 'Work2301' || n, now(), n in (1, 2, 3, 5), case n when 5 then now() end
from generate_series(1, 6) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/work-' || n, pg_temp.p(n), 'k', 'a'
from unnest(array[1, 2, 4, 5]) n;

insert into competitions (id, slug, name, starts_on, ends_on)
values (pg_temp.p(7), 'work-2301', 'Soirées 2301', '2001-07-10', '2001-07-13');
-- The evening of the 10th: two finals, and a heat after midnight that still belongs to it.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select ('23010000-0000-0000-0000-0000000000e' || x.n)::uuid, pg_temp.p(7), 'work-2301-' || x.n,
       x.discipline, 'F', x.round, x.at, x.at
from (values (1, '100 m', 'final', '2001-07-10 20:00+02'::timestamptz),
             (2, '200 m', 'final', '2001-07-10 21:00+02'),
             (3, '400 m', 'series', '2001-07-11 01:00+02')) x(n, discipline, round, at);

create function pg_temp.alerts(p_now timestamptz) returns table (n int, what text, waiting int)
language sql as $$
  select right(d.user_id::text, 1)::int, d.payload ->> 'what', (d.payload ->> 'count')::int
  from private.admin_work_due(p_now) d
  order by 1, 2
$$;
-- Records what is due as sent, as the Edge Function does.
create function pg_temp.send(p_now timestamptz) returns void language sql as $$
  select private.reminder_mark_sent(jsonb_agg(jsonb_build_object(
    'user_id', d.user_id, 'kind', d.kind, 'evening', d.evening, 'ref', d.ref)))
  from private.admin_work_due(p_now) d
$$;

set local role authenticated;
select throws_ok($$select * from private.admin_work_due()$$, '42501', null,
  'the app cannot read the alerts');
set local role anon;
select throws_ok($$select * from private.admin_work_due()$$, '42501', null, 'nor can a visitor');
reset role;

-- 1. The results left to enter ----------------------------------------------------------------------
select is_empty($$select * from pg_temp.alerts('2001-07-10 22:30+02')$$,
  'nothing while the evening is under way');
select is_empty($$select * from pg_temp.alerts('2001-07-11 07:59+02')$$,
  'nothing before 8:00 in Paris');
select results_eq($$select * from pg_temp.alerts('2001-07-11 08:00+02')$$,
  $$values (1, 'results', 3), (2, 'results', 3)$$,
  'one message for the whole evening, only to the admins with a device, not blocked');
select is_empty($$select * from pg_temp.alerts('2001-07-11 23:00+02')$$,
  'nothing from 23:00 in Paris');
select results_eq($$select distinct payload from private.admin_work_due('2001-07-11 08:00+02')$$,
  $$values ('{"what": "results", "count": 3}'::jsonb)$$, 'a number, no name');
select results_eq(
  $$select distinct d.user_id, jsonb_array_length(d.devices)
    from private.reminder_due('2001-07-11 08:00+02') d where d.ref like 'results:%' order by 1$$,
  $$values (pg_temp.p(1), 1), (pg_temp.p(2), 1)$$,
  'the push notifications job reads the alert');

select pg_temp.send('2001-07-11 08:00+02');
select is_empty($$select * from pg_temp.alerts('2001-07-11 08:01+02')$$, 'sent once');
select is_empty($$select * from pg_temp.alerts('2001-07-12 08:00+02')$$,
  'nor again the next day for the same evening');

insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/work-3', pg_temp.p(3), 'k', 'a');
select results_eq($$select * from pg_temp.alerts('2001-07-11 12:00+02')$$,
  $$values (3, 'results', 3)$$, 'an admin who turns notifications on learns what still waits');
select pg_temp.send('2001-07-11 12:00+02');

-- The evening of the 12th: one final; two results of the 10th came in, one is still missing.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
values ('23010000-0000-0000-0000-0000000000e4', pg_temp.p(7), 'work-2301-4', '800 m', 'F', 'final',
        '2001-07-12 20:00+02', '2001-07-12 20:00+02');
update events set status = 'finished' where slug in ('work-2301-1', 'work-2301-2');
select results_eq($$select * from pg_temp.alerts('2001-07-13 08:00+02')$$,
  $$values (1, 'results', 2), (2, 'results', 2), (3, 'results', 2)$$,
  'a new evening: one message, that counts what an older one still misses');
select pg_temp.send('2001-07-13 08:00+02');
update events set status = 'finished' where slug = 'work-2301-4';
select is_empty($$select * from pg_temp.alerts('2001-07-13 09:00+02')$$,
  'the older evening alone does not start a second message');
update events set status = 'finished' where slug = 'work-2301-3';

-- 2. The reports ------------------------------------------------------------------------------------
insert into leagues (id, name, owner_id, is_public) values
  (pg_temp.p(8), 'Ligue douteuse', pg_temp.p(6), true),
  (pg_temp.p(9), 'Autre ligue', pg_temp.p(6), true);
insert into league_reports (league_id, user_id) values (pg_temp.p(8), pg_temp.p(4));
select results_eq($$select * from pg_temp.alerts('2001-07-14 15:00+02')$$,
  $$values (1, 'reports', 1), (2, 'reports', 1), (3, 'reports', 1)$$,
  'a first report: told at once, only to the admins');
select is_empty($$select * from pg_temp.alerts('2001-07-14 03:00+02')$$, 'never at night');
select is_empty($$select * from pg_temp.alerts('2001-07-14 23:30+02')$$, 'nor late in the evening');
select results_eq($$select distinct payload from private.admin_work_due('2001-07-14 15:00+02')$$,
  $$values ('{"what": "reports", "count": 1}'::jsonb)$$,
  'neither the pseudo nor what is reported');
select pg_temp.send('2001-07-14 15:00+02');

insert into league_reports (league_id, user_id) values (pg_temp.p(9), pg_temp.p(4)),
                                                       (pg_temp.p(9), pg_temp.p(1));
select is_empty($$select * from pg_temp.alerts('2001-07-14 16:00+02')$$,
  'the next reports of the day wait');
select results_eq($$select * from pg_temp.alerts('2001-07-15 08:00+02')$$,
  $$values (1, 'reports', 2), (2, 'reports', 2), (3, 'reports', 2)$$,
  'the next day, one message for all: things reported, as the queue counts them');
select pg_temp.send('2001-07-15 08:00+02');
select is_empty($$select * from pg_temp.alerts('2001-07-15 22:00+02')$$, 'once a day');
select is((select count(*)::int from pg_temp.alerts('2001-07-16 08:00+02')), 3,
  'again the day after while they wait');

-- Both at once: two messages, each opens its own page.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
values ('23010000-0000-0000-0000-0000000000e5', pg_temp.p(7), 'work-2301-5', '1500 m', 'F', 'final',
        '2001-07-15 20:00+02', '2001-07-15 20:00+02');
select results_eq($$select * from pg_temp.alerts('2001-07-16 08:00+02') where n = 1$$,
  $$values (1, 'reports', 2), (1, 'results', 1)$$, 'results and reports each have their message');

delete from league_reports;
select is((select count(*)::int from pg_temp.alerts('2001-07-16 08:00+02') where what = 'reports'),
  0, 'nothing once the queue is empty');

-- Winter: Paris is one hour ahead of UTC, not two.
select is_empty($$select * from pg_temp.alerts('2001-12-20 06:30+00')$$, '7:30 in winter is too early');

update private.push_settings set admin_alerts = false;
select is_empty($$select * from pg_temp.alerts('2001-07-16 08:00+02')$$,
  'nothing when the admin alerts are off (pre-production)');

select * from finish();
rollback;
