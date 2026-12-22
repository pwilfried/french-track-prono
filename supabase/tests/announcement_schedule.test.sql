-- pgTAP (#1328): scheduled and self-removing announcements, safe links, aggregated counters.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('f1328000-0000-0000-0000-000000000001', 'player@example.test'),
  ('f1328000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f1328000-0000-0000-0000-000000000001', 'Joueur1328', now()),
  ('f1328000-0000-0000-0000-000000000002', 'Admin1328', now());
update profiles set is_admin = true where id = 'f1328000-0000-0000-0000-000000000002';

create temp table ctx (online uuid, later uuid, gone uuid);
grant all on ctx to authenticated;
insert into ctx default values;

select set_config('request.jwt.claims',
  json_build_object('sub', 'f1328000-0000-0000-0000-000000000002', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;

-- The link: https or a page of the app, never another site in disguise.
select throws_ok($$ select admin_publish_announcement('schedule', 'Lien', null, '//evil.test') $$,
  '22023', null, 'a protocol-relative link is refused');
select throws_ok($$ select admin_publish_announcement('schedule', 'Lien', null, '/\evil.test') $$,
  '22023', null, 'a backslash link is refused');
select throws_ok($$ select admin_publish_announcement('schedule', 'Lien', null, 'javascript:alert(1)') $$,
  '22023', null, 'a javascript link is refused');
select throws_ok($$ select admin_publish_announcement('schedule', 'Lien', null, 'https://a.test/x y') $$,
  '22023', null, 'a link with a space is refused');
select throws_ok($$ select admin_publish_announcement('schedule', 'Retrait', null, null, false,
  now() + interval '2 days', now() + interval '1 day') $$,
  '22023', null, 'a removal before the publication is refused');

update ctx set
  online = admin_publish_announcement('schedule', 'En ligne', null, '/communaute'),
  later = admin_publish_announcement('schedule', 'Plus tard', null, null, false,
    now() + interval '1 day', null),
  gone = admin_publish_announcement('schedule', 'Fini', null, null);
-- Backdate: published two days ago, removed one day ago.
reset role;
update announcements set published_at = now() - interval '2 days', remove_at = now() - interval '1 day'
  where id = (select gone from ctx);

-- A player reads what is online only.
select set_config('request.jwt.claims',
  json_build_object('sub', 'f1328000-0000-0000-0000-000000000001', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select is((select count(*)::int from announcements where id in (select online from ctx)), 1,
  'a player reads an announcement that is online');
select is((select count(*)::int from announcements where id in (select later from ctx)), 0,
  'a player does not read a scheduled one');
select is((select count(*)::int from announcements where id in (select gone from ctx)), 0,
  'a player does not read a removed one');

-- Counters: only a visible announcement counts.
select record_announcement_view((select online from ctx));
select record_announcement_view((select online from ctx));
select record_announcement_click((select online from ctx));
select record_announcement_view((select later from ctx));
select is((select views from announcements where id = (select online from ctx)), 1, 'views are counted once per player (#2115)');
select is((select clicks from announcements where id = (select online from ctx)), 1, 'clicks are counted');
select throws_ok($$ update announcements set views = 999 $$, '42501', null,
  'a player cannot write the counters directly');

-- The admin reads the scheduled one too.
select set_config('request.jwt.claims',
  json_build_object('sub', 'f1328000-0000-0000-0000-000000000002', 'role', 'authenticated', 'aal', 'aal2')::text, true);
select is((select count(*)::int from announcements where id in (select later from ctx)), 1,
  'the admin reads a scheduled announcement');

select * from finish();
rollback;
