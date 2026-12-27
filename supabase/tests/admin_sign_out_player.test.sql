-- pgTAP: the admin signs a player out of every device (#2381). Their sessions, refresh tokens and
-- notification devices go, nobody else's; and an access token issued before, valid for an hour at
-- most, no longer deletes the account nor turns notifications on.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(20);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('23810000-0000-0000-0000-00000000000' || n)::uuid
$$;
-- The session n of a player is 10 * player + n.
create function pg_temp.s(n int) returns uuid language sql immutable as $$
  select ('23810000-0000-0000-0001-0000000000' || n)::uuid
$$;
create function pg_temp.act_as(p_player int, p_session int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_player),
    'role', 'authenticated', 'aal', 'aal2', 'session_id', pg_temp.s(p_session))::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.s(int), pg_temp.act_as(int, int)
  to authenticated, anon;

-- 1 the admin, 2 the player whose account is stolen, 3 another player, 4 another admin.
insert into auth.users (id, email)
select pg_temp.p(n), 'signout' || n || '@example.test' from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), (array['Admin2381', 'Volée2381', 'Tiers2381', 'Autre2381'])[n], now(), n in (1, 4)
from generate_series(1, 4) n;
insert into auth.sessions (id, user_id, created_at, updated_at, ip, user_agent)
select pg_temp.s(s), pg_temp.p(s / 10), now(), now(), '192.0.2.7', 'Voleur/1.0'
from unnest(array[11, 21, 22, 31, 41]) s;
insert into auth.refresh_tokens (token, user_id, session_id, revoked)
select 'signout-' || s, pg_temp.p(s / 10), pg_temp.s(s), false from unnest(array[21, 22, 31]) s;

-- Who may not -------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select admin_sign_out_player(pg_temp.p(2))$$, '42501', null,
  'a visitor signs nobody out');
set local role authenticated;
select pg_temp.act_as(3, 31);
select throws_ok($$select admin_sign_out_player(pg_temp.p(2))$$, '42501', null,
  'nor does another player');
select throws_ok($$select admin_sign_out_player(pg_temp.p(3))$$, '42501', null,
  'nor a player for themselves');
select throws_ok($$select private.require_live_session()$$, '42501', null,
  'the check of the session is not open to the players');

-- With a live session, the sensitive actions go through.
select lives_ok($$select save_push_subscription('https://push.example.test/2381-3', 'k', 'a')$$,
  'a signed-in player turns notifications on');
select pg_temp.act_as(2, 21);
select save_push_subscription('https://push.example.test/2381-2a', 'k', 'a');
select pg_temp.act_as(2, 22);
select save_push_subscription('https://push.example.test/2381-2b', 'k', 'a');

-- The admin ---------------------------------------------------------------------------------------
select pg_temp.act_as(1, 11);
select throws_ok($$select admin_sign_out_player(pg_temp.p(4))$$, 'P0002', null,
  'an admin account is refused');
select throws_ok($$select admin_sign_out_player(pg_temp.p(9))$$, 'P0002', null,
  'so is an unknown player');
select lives_ok($$select admin_sign_out_player(pg_temp.p(2))$$, 'the admin signs the player out');
reset role;
select is((select count(*)::int from auth.sessions where user_id = pg_temp.p(2)), 0,
  'every session of the player is gone');
select is((select count(*)::int from auth.refresh_tokens where user_id = pg_temp.p(2)::text), 0,
  'and what renewed them');
select is((select count(*)::int from push_subscriptions where user_id = pg_temp.p(2)), 0,
  'and their notification devices');
select is((select count(*)::int from auth.sessions
           where id in (pg_temp.s(11), pg_temp.s(31), pg_temp.s(41))), 3,
  'the sessions of the others stay');
select is((select count(*)::int from push_subscriptions where user_id = pg_temp.p(3)), 1,
  'and their devices');
select results_eq(
  $$select payload, before is null and after is null, reversible from admin_actions
    where action = 'sign_out_player' and admin_id = pg_temp.p(1)$$,
  $$values (jsonb_build_object('player', pg_temp.p(2), 'pseudo', 'Volée2381'), true, false)$$,
  'one line in the Historique, that cannot be undone, without address nor device');

-- The access token of the thief, still valid -------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(2, 21);
select throws_ok($$select delete_my_account()$$, '42501', null,
  'a token whose session is closed no longer deletes the account');
select throws_ok($$select save_push_subscription('https://push.example.test/2381-2a', 'k', 'a')$$,
  '42501', null, 'nor turns notifications on again');
-- A session of somebody else does not stand for it.
select pg_temp.act_as(2, 31);
select throws_ok($$select delete_my_account()$$, '42501', null, 'nor with the session of another');

-- The player signs in again: a new session.
reset role;
insert into auth.sessions (id, user_id, created_at, updated_at)
values (pg_temp.s(23), pg_temp.p(2), now(), now());
set local role authenticated;
select pg_temp.act_as(2, 23);
select lives_ok($$select save_push_subscription('https://push.example.test/2381-2a', 'k', 'a')$$,
  'back with a new session, the player turns notifications on');
select lives_ok($$select delete_my_account()$$, 'and may delete their account');
reset role;
select is((select count(*)::int from auth.users where id = pg_temp.p(2)), 0, 'which is gone');

select * from finish();
rollback;
