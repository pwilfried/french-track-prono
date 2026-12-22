-- pgTAP: the free push of the admin (#1330). Admin only, 1 free send a day checked by the server,
-- a send that waits 10 seconds and can be cancelled (a cancelled one never goes out), the
-- « FrenchTrack » preference respected, a test going to the admin's own devices only.
-- Everything is rolled back at the end.
begin;
select plan(23);

insert into auth.users (id, email) values
  ('ad500000-0000-0000-0000-000000000001', 'admin-push@example.test'),
  ('ad500000-0000-0000-0000-000000000002', 'on-push@example.test'),
  ('ad500000-0000-0000-0000-000000000003', 'off-push@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('ad500000-0000-0000-0000-000000000001', 'Admin Push', now()),
  ('ad500000-0000-0000-0000-000000000002', 'Joueur On', now()),
  ('ad500000-0000-0000-0000-000000000003', 'Joueur Off', now());
update profiles set is_admin = true where id = 'ad500000-0000-0000-0000-000000000001';
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/1', 'ad500000-0000-0000-0000-000000000001', 'k', 'a'),
  ('https://push.example.test/2', 'ad500000-0000-0000-0000-000000000002', 'k', 'a'),
  ('https://push.example.test/3', 'ad500000-0000-0000-0000-000000000003', 'k', 'a');
insert into reminder_settings (user_id, frenchtrack) values
  ('ad500000-0000-0000-0000-000000000003', false);

-- A player.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad500000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/communaute', 'all', null, false)$$,
  '42501', null, 'a player cannot send a notification');
select throws_ok($$select * from admin_push_audience('all', null)$$, '42501', null,
  'a player cannot read the audience');
select throws_ok($$select * from admin_pushes$$, '42501', null,
  'a player cannot read the sends directly');
reset role;
set local role anon;
select throws_ok($$select admin_cancel_push(gen_random_uuid())$$, '42501', null,
  'a visitor cannot cancel a send');
reset role;

-- The admin.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad500000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq($$select reached, muted from admin_push_audience('all', null)$$,
  $$values (2, 1)$$, 'the audience counts the players reached and those who muted FrenchTrack');
select throws_ok($$select admin_schedule_push(repeat('a', 41), 'Message', '/communaute', 'all', null, false)$$,
  '22023', null, 'a title over 40 characters is refused');
select throws_ok($$select admin_schedule_push('Titre', repeat('a', 121), '/communaute', 'all', null, false)$$,
  '22023', null, 'a message over 120 characters is refused');
select throws_ok($$select admin_schedule_push('Titre ' || U&'\+01F3C6', 'Message', '/communaute', 'all', null, false)$$,
  '22023', null, 'an emoji is refused');
select throws_ok($$select admin_schedule_push('Titre', 'Message', 'https://example.test', 'all', null, false)$$,
  '22023', null, 'only a page of the app can be linked');
-- #2113: "/\evil.test" resolves to another site in a browser.
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/\evil.test', 'all', null, false)$$,
  '22023', null, 'a link with a backslash is refused');
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/ligues x', 'all', null, false)$$,
  '22023', null, 'a link with a space is refused');
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/profil', 'all', null, false)$$,
  '22023', null, 'a page outside the four destinations is refused');
reset role;
select throws_ok($$insert into admin_pushes (created_by, title, message, link, target, send_at)
  values ('ad500000-0000-0000-0000-000000000001', 'Titre', 'Message', '/\evil.test', 'all', now())$$,
  '23514', null, 'the table refuses a link outside the four destinations');
select lives_ok($$insert into admin_pushes (created_by, title, message, link, target, test, send_at)
  values ('ad500000-0000-0000-0000-000000000001', 'Titre', 'Message', '/ligues', 'all', true, now() - interval '2 hours')$$,
  'the table takes one of the four destinations');
delete from admin_pushes;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad500000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/communaute', 'league', null, false)$$,
  '22023', null, 'a league target needs a league');

create temp table sent as
  select admin_schedule_push('Finale ce soir', 'Les pronos ferment à 21 h', '/communaute', 'all', null, false) as id;
grant select on sent to authenticated;
select throws_ok($$select admin_schedule_push('Autre', 'Deuxième', '/communaute', 'all', null, false)$$,
  '53400', null, 'a second free send the same day is refused');
select is((select remaining from admin_push_state()), 0, 'no free send left today');

-- Not due before its 10 seconds.
reset role;
select is((select count(*)::int from private.reminder_due() where kind = 'admin_push'), 0,
  'the server waits the delay: nothing leaves at once');

-- Sent now: the reached player only (the one who muted FrenchTrack is left out).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad500000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((select admin_send_push_now((select id from sent))), 'the admin sends it at once');
reset role;
select results_eq($$select user_id from private.reminder_due() where kind = 'admin_push' order by 1$$,
  $$values ('ad500000-0000-0000-0000-000000000001'::uuid), ('ad500000-0000-0000-0000-000000000002'::uuid)$$,
  'players who muted FrenchTrack are not sent it');
select private.reminder_mark_sent(jsonb_build_array(jsonb_build_object(
  'user_id', 'ad500000-0000-0000-0000-000000000002', 'kind', 'admin_push',
  'evening', current_date, 'ref', 'push:' || (select id from sent))));
select is((select count(*)::int from private.reminder_due()
           where kind = 'admin_push' and user_id = 'ad500000-0000-0000-0000-000000000002'), 0,
  'a player is never sent it twice');

-- Cancelled: it never goes out.
update admin_pushes set send_at = now() + interval '10 seconds', cancelled_at = null;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"ad500000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((select admin_cancel_push((select id from sent))), 'the admin cancels it within the delay');
reset role;
update admin_pushes set send_at = now() - interval '1 second';
select is((select count(*)::int from private.reminder_due() where kind = 'admin_push'), 0,
  'a cancelled send never goes out');

select * from finish();
rollback;
