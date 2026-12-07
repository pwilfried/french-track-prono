-- pgTAP: admin sign-in devices (#1298). A new device is flagged, a known one is not, every
-- sign-in is a security line, and no one but an admin (second factor passed) reads the devices.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-000000001298', 'admin-1298@example.test'),
  ('dddddddd-0000-0000-0000-000000001299', 'player-1298@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dddddddd-0000-0000-0000-000000001298', 'Admin1298', now(), true),
  ('dddddddd-0000-0000-0000-000000001299', 'Player1298', now(), false);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001298","role":"authenticated","aal":"aal2"}', true);

select is(admin_record_sign_in(repeat('a', 64)), true, 'a new device is flagged');
select is(admin_record_sign_in(repeat('a', 64)), false, 'the same device is not');
select is(admin_record_sign_in(repeat('b', 64)), true, 'another device is flagged');
select is((select count(*)::int from admin_actions where action = 'admin_sign_in'), 3,
  'every sign-in is a line of the log');
select is((select count(*)::int from admin_actions
  where action = 'admin_sign_in' and (payload ->> 'new_device')::boolean), 2,
  'two of them say new device');
select throws_ok($$select admin_record_sign_in('not-a-hash')$$, '22023', 'invalid device',
  'a fingerprint is a hash');
select is((select count(*)::int from admin_devices), 2, 'an admin reads the devices');

select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001299","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from admin_devices), 0, 'a player reads no device');
select throws_ok($$select admin_record_sign_in(repeat('c', 64))$$, '42501',
  'only an admin records a sign-in', 'a player cannot record a sign-in');

select * from finish();
rollback;
