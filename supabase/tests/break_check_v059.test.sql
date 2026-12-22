-- pgTAP (#1919): break check of v0.59 (announcements and notifications). A visitor, a player or an
-- admin without their second factor goes around the back-office: the functions the milestone added
-- (free push, scheduled announcements, counters) and direct writes into its new table. Then the
-- admin's trapped links (javascript:, http:, data:, protocol-relative), the daily limit dodged with
-- a test or a cancelled send, a push to a player who muted FrenchTrack or was blocked, and a player
-- counting views of an announcement not yet online. Every attack is refused. Rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('b5b90000-0000-0000-0000-000000000001', 'break59-player@example.test'),
  ('b5b90000-0000-0000-0000-000000000002', 'break59-admin@example.test'),
  ('b5b90000-0000-0000-0000-000000000003', 'break59-muted@example.test'),
  ('b5b90000-0000-0000-0000-000000000004', 'break59-blocked@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('b5b90000-0000-0000-0000-000000000001', 'Casseur59', now()),
  ('b5b90000-0000-0000-0000-000000000002', 'Admin59', now()),
  ('b5b90000-0000-0000-0000-000000000003', 'Muet59', now());
insert into profiles (id, pseudo, age_confirmed_at, blocked_at) values
  ('b5b90000-0000-0000-0000-000000000004', 'Bloque59', now(), now());
update profiles set is_admin = true where id = 'b5b90000-0000-0000-0000-000000000002';
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/b59-1', 'b5b90000-0000-0000-0000-000000000001', 'k', 'a'),
  ('https://push.example.test/b59-2', 'b5b90000-0000-0000-0000-000000000002', 'k', 'a'),
  ('https://push.example.test/b59-3', 'b5b90000-0000-0000-0000-000000000003', 'k', 'a'),
  ('https://push.example.test/b59-4', 'b5b90000-0000-0000-0000-000000000004', 'k', 'a');
insert into reminder_settings (user_id, frenchtrack) values
  ('b5b90000-0000-0000-0000-000000000003', false);

create temp table ctx (hidden uuid, trial uuid, dropped uuid, sent uuid);
grant all on ctx to authenticated;
insert into ctx default values;

-- 1. A visitor: no function of the milestone is callable.
select ok(not has_function_privilege('anon', 'admin_push_audience(text, uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_push_state()', 'execute')
          and not has_function_privilege('anon', 'admin_push_targets()', 'execute')
          and not has_function_privilege('anon',
                'admin_schedule_push(text, text, text, text, uuid, boolean)', 'execute')
          and not has_function_privilege('anon', 'admin_cancel_push(uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_send_push_now(uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_pushes_history(int)', 'execute')
          and not has_function_privilege('anon',
                'admin_publish_announcement(text, text, text, text, boolean, timestamptz, timestamptz)',
                'execute')
          and not has_function_privilege('anon', 'record_announcement_view(uuid)', 'execute')
          and not has_function_privilege('anon', 'record_announcement_click(uuid)', 'execute'),
  'a visitor cannot call the functions of the milestone');

-- 2. The cron functions stay out of reach of a signed-in player.
select ok(not has_function_privilege('authenticated', 'private.admin_push_due(timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'private.admin_push_failed(jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'private.reminder_due(timestamptz)', 'execute'),
  'a player cannot read the sends due nor mark devices failed');

-- 3. A player calls the admin functions directly.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b90000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_send_push_now(gen_random_uuid())$$, '42501', null,
  'a player cannot hurry a send');
select throws_ok($$select * from admin_pushes_history(50)$$, '42501', null,
  'a player cannot read the sends');
select throws_ok($$select * from admin_push_state()$$, '42501', null,
  'a player cannot read the sends left today');
select throws_ok($$select * from admin_push_targets()$$, '42501', null,
  'a player cannot list the leagues a send can target');
select throws_ok($$select admin_publish_announcement('schedule', 'Faux', null, '/communaute')$$,
  '42501', null, 'a player cannot publish an announcement');
select throws_ok($$insert into admin_pushes (created_by, title, message, link, target, send_at)
                   values (auth.uid(), 'Faux', 'Faux', '/', 'all', now())$$,
  '42501', null, 'a player cannot write a send directly');
reset role;

-- 4. An admin without their second factor.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b90000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
select throws_ok($$select admin_schedule_push('Titre', 'Message', '/communaute', 'all', null, false)$$,
  '42501', null, 'an admin without their second factor cannot send a notification');
select throws_ok($$select admin_publish_announcement('schedule', 'Titre', null, '/communaute')$$,
  '42501', null, 'an admin without their second factor cannot publish an announcement');
reset role;

-- 5. The admin's trapped links.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b90000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_publish_announcement('schedule', 'Lien', null, 'http://example.test/x')$$,
  '22023', null, 'an http announcement link is refused');
select throws_ok($$select admin_publish_announcement('schedule', 'Lien', null, 'JavaScript:alert(1)')$$,
  '22023', null, 'a javascript link in capitals is refused');
select throws_ok($$select admin_publish_announcement('schedule', 'Lien', null,
                   'data:text/html,<script>alert(1)</script>')$$,
  '22023', null, 'a data link is refused');
select throws_ok($$select admin_publish_announcement('schedule', 'Lien', null, 'https://')$$,
  '22023', null, 'an https link without a host is refused');
select throws_ok($$select admin_schedule_push('Titre', 'Message', 'javascript:alert(1)', 'all', null, false)$$,
  '22023', null, 'a javascript push link is refused');
select throws_ok($$select admin_schedule_push('Titre', 'Message', '//evil.test', 'all', null, false)$$,
  '22023', null, 'a protocol-relative push link is refused');

-- 6. The daily limit: a test does not use it, a cancelled send gives it back, nothing more.
update ctx set hidden = admin_publish_announcement('schedule', 'Demain', null, '/communaute', false,
  now() + interval '1 day');
update ctx set trial = admin_schedule_push('Essai', 'Essai', '/communaute', 'all', null, true);
select is((select remaining from admin_push_state()), 1, 'a test send does not use the free send of the day');
update ctx set dropped = admin_schedule_push('Annulee', 'Annulee', '/communaute', 'all', null, false);
select ok(admin_cancel_push((select dropped from ctx)), 'the admin cancels a send within the delay');
select ok(not admin_send_push_now((select dropped from ctx)), 'a cancelled send cannot be sent at once');
update ctx set sent = admin_schedule_push('Finale', 'Ce soir', '/communaute', 'all', null, false);
select ok(admin_send_push_now((select sent from ctx)), 'a cancelled send gives the free send back');
reset role;

-- 7. Who the sends reach.
select is((select count(*)::int from private.reminder_due()
           where kind = 'admin_push' and ref = 'push:' || (select trial from ctx)
             and user_id <> 'b5b90000-0000-0000-0000-000000000002'), 0,
  'a test send reaches the admin only');
select is((select count(*)::int from private.reminder_due()
           where kind = 'admin_push' and user_id in ('b5b90000-0000-0000-0000-000000000003',
                                                     'b5b90000-0000-0000-0000-000000000004')), 0,
  'a player who muted FrenchTrack or was blocked is not sent anything');
select is((select count(*)::int from private.reminder_due()
           where kind = 'admin_push' and ref = 'push:' || (select dropped from ctx)), 0,
  'a cancelled send never leaves');

-- 8. A player counts views and clicks of an announcement not yet online.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b5b90000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select record_announcement_view((select hidden from ctx));
select record_announcement_click((select hidden from ctx));
reset role;
select is((select views + clicks from announcements where id = (select hidden from ctx)), 0,
  'a scheduled announcement counts no view nor click');

select * from finish();
rollback;
