-- pgTAP: the admin team (#1297). Only the owner adds or removes an admin, through the two
-- functions, each change a security line of the admin log; the owner cannot be removed; nobody
-- gives themselves the role by a direct update. Rolled back at the end.
begin;
select plan(26);

-- No owner but the one of this test.
update profiles set is_owner = false where is_owner;

insert into auth.users (id, email, last_sign_in_at) values
  ('a7ea0000-0000-0000-0000-000000000001', 'owner@example.test', now() - interval '1 hour'),
  ('a7ea0000-0000-0000-0000-000000000002', 'admin@example.test', null),
  ('a7ea0000-0000-0000-0000-000000000003', 'player@example.test', null),
  ('a7ea0000-0000-0000-0000-000000000004', 'blocked@example.test', null);
insert into profiles (id, pseudo, age_confirmed_at, is_admin, is_owner, blocked_at) values
  ('a7ea0000-0000-0000-0000-000000000001', 'TeamOwner', now(), true, true, null),
  ('a7ea0000-0000-0000-0000-000000000002', 'TeamAdmin', now(), true, false, null),
  ('a7ea0000-0000-0000-0000-000000000003', 'TeamPlayer', now(), false, false, null),
  ('a7ea0000-0000-0000-0000-000000000004', 'TeamBlocked', now(), false, false, now());
-- The owner has an authenticator app; the admin has not set one up yet.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at,
                              updated_at, secret)
values (gen_random_uuid(), 'a7ea0000-0000-0000-0000-000000000001', 'app', 'totp', 'verified',
        now(), now(), 'secret');

select throws_ok(
  $$update profiles set is_owner = true where id = 'a7ea0000-0000-0000-0000-000000000002'$$,
  '23505', null, 'there is only one owner');
select throws_ok(
  $$update profiles set is_admin = false where id = 'a7ea0000-0000-0000-0000-000000000001'$$,
  '23514', null, 'the owner stays an admin');

select ok(not has_function_privilege('anon', 'admin_add_admin(text)', 'execute'),
  'a visitor cannot call admin_add_admin');
select ok(not has_function_privilege('anon', 'admin_remove_admin(uuid)', 'execute'),
  'a visitor cannot call admin_remove_admin');
select ok(not has_function_privilege('anon', 'admin_team()', 'execute'),
  'a visitor cannot call admin_team');

set local role authenticated;

-- A player --------------------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a7ea0000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);

select throws_ok(
  $$update profiles set is_admin = true where id = 'a7ea0000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a player cannot make himself admin by a direct update');
select throws_ok(
  $$update profiles set is_owner = true where id = 'a7ea0000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a player cannot make himself owner by a direct update');
select throws_ok($$select admin_add_admin('TeamPlayer')$$, '42501', null,
  'a player cannot add himself as admin');
select throws_ok($$select * from admin_team()$$, '42501', null, 'a player cannot read the team');

-- An admin who is not the owner -----------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a7ea0000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select throws_ok($$select admin_add_admin('TeamPlayer')$$, '42501', null,
  'an admin who is not the owner cannot add an admin');
select throws_ok(
  $$select admin_remove_admin('a7ea0000-0000-0000-0000-000000000001')$$, '42501', null,
  'an admin who is not the owner cannot remove an admin');
select throws_ok(
  $$update profiles set is_owner = true where id = 'a7ea0000-0000-0000-0000-000000000002'$$,
  '42501', null, 'an admin cannot make himself owner by a direct update');
select is(
  (select array_agg(pseudo || ':' || is_owner || ':' || second_factor order by pseudo)
   from admin_team() where pseudo like 'Team%'),
  array['TeamAdmin:false:false', 'TeamOwner:true:true'],
  'an admin reads the team: owner or not, second factor on or not');

-- The owner without the second factor -----------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a7ea0000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);

select throws_ok($$select admin_add_admin('TeamPlayer')$$, '42501', null,
  'the owner cannot add an admin without the second factor');

-- The owner -------------------------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"a7ea0000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select throws_ok($$select admin_add_admin('Nobody here')$$, 'P0002', null,
  'the owner cannot add a pseudo without an account');
select throws_ok($$select admin_add_admin('teamadmin')$$, 'FT071', null,
  'the owner cannot add an admin twice');
select throws_ok($$select admin_add_admin('TeamBlocked')$$, 'FT072', null,
  'the owner cannot add a blocked player');
select is(admin_add_admin('  teamplayer '), 'a7ea0000-0000-0000-0000-000000000003'::uuid,
  'the owner adds a player by pseudo, whatever the case');
select is(
  (select count(*)::int from admin_actions where action = 'add_admin'
     and admin_id = 'a7ea0000-0000-0000-0000-000000000001'
     and payload ->> 'user_id' = 'a7ea0000-0000-0000-0000-000000000003'
     and after = '{"is_admin": true}'::jsonb),
  1, 'adding an admin writes a security line in the log');

select throws_ok(
  $$select admin_remove_admin('a7ea0000-0000-0000-0000-000000000001')$$, 'FT073', null,
  'the owner cannot remove himself');
select throws_ok(
  $$select admin_remove_admin('a7ea0000-0000-0000-0000-000000000004')$$, 'P0002', null,
  'the owner cannot remove a player who is not admin');
select lives_ok($$select admin_remove_admin('a7ea0000-0000-0000-0000-000000000002')$$,
  'the owner removes an admin');
select is(
  (select count(*)::int from admin_actions where action = 'remove_admin'
     and payload ->> 'user_id' = 'a7ea0000-0000-0000-0000-000000000002'
     and before = '{"is_admin": true}'::jsonb),
  1, 'removing an admin writes a security line in the log');
select throws_ok(
  $$update profiles set is_owner = false where id = 'a7ea0000-0000-0000-0000-000000000001'$$,
  '42501', null, 'even the owner cannot change the flags by a direct update');

reset role;

select is(
  (select array_agg(pseudo order by pseudo) from profiles where is_admin and pseudo like 'Team%'),
  array['TeamOwner', 'TeamPlayer'], 'the team is the owner and the player added');
select is((select is_owner from profiles where id = 'a7ea0000-0000-0000-0000-000000000001'), true,
  'the owner is still the owner');

select * from finish();
rollback;
