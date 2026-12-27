-- pgTAP: the acceptance of the terms and the privacy policy is kept, add only (#1341).
begin;
select plan(15);

insert into auth.users (id, email) values
  ('cccccccc-0000-0000-0000-000000001341', 'hana@example.test'),
  ('cccccccc-0000-0000-0000-000000001342', 'ivo@example.test'),
  ('cccccccc-0000-0000-0000-000000001343', 'admin-1341@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('cccccccc-0000-0000-0000-000000001341', 'Hana', now(), false),
  ('cccccccc-0000-0000-0000-000000001342', 'Ivo', now(), false),
  ('cccccccc-0000-0000-0000-000000001343', 'Admin1341', now(), true);

-- A live session, asked by delete_my_account() (#2381).
insert into auth.sessions (id, user_id) values ('cccccccc-0000-0000-0000-000000001341', 'cccccccc-0000-0000-0000-000000001341');

set local role authenticated;

-- Hana accepts both texts.
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001341","role":"authenticated","aal":"aal2"}', true);
select lives_ok(
  $$select accept_legal_texts(array['terms', 'privacy'], array['2026-12-06', '2026-12-06'])$$,
  'a player accepts the terms and the privacy policy');
select is((select count(*)::int from consents), 2, 'one row per text');
select lives_ok(
  $$select accept_legal_texts(array['terms'], array['2026-12-06'])$$,
  'accepting the same version again is harmless');
select is((select count(*)::int from consents), 2, 'and adds no row');
select throws_ok(
  $$select accept_legal_texts(array['cookies'], array['2026-12-06'])$$,
  '22023', null, 'an unknown text is refused');
select throws_ok(
  $$select accept_legal_texts(array['terms'], array['v2'])$$,
  '22023', null, 'a version that is not a day is refused');
select throws_ok(
  $$insert into consents (user_id, kind, version)
    values ('cccccccc-0000-0000-0000-000000001341', 'terms', '2027-01-01')$$,
  '42501', null, 'no direct insert through the API');

-- Neither changed nor deleted by the player.
select throws_ok(
  $$update consents set accepted_at = '2020-01-01'
    where user_id = 'cccccccc-0000-0000-0000-000000001341'$$,
  '42501', null, 'no update through the API');
select throws_ok(
  $$delete from consents where user_id = 'cccccccc-0000-0000-0000-000000001341'$$,
  '42501', null, 'no delete through the API');
reset role;
select is((select count(*)::int from consents
  where user_id = 'cccccccc-0000-0000-0000-000000001341' and accepted_at > '2020-01-02'), 2,
  'the player can neither change nor delete their consents');
set local role authenticated;

-- Ivo reads none of Hana's rows.
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001342","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from consents), 0, 'a player reads only their own consents');

-- An admin reads them all.
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001343","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from consents
  where user_id = 'cccccccc-0000-0000-0000-000000001341'), 2, 'an admin reads them');

-- A visitor cannot accept anything.
reset role;
set local role anon;
select throws_ok(
  $$select accept_legal_texts(array['terms'], array['2026-12-06'])$$,
  '42501', null, 'a visitor cannot accept');
reset role;

-- The consents go with the account.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001341","session_id":"cccccccc-0000-0000-0000-000000001341","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select delete_my_account()$$, 'the player deletes their account');
reset role;
select is((select count(*)::int from consents
  where user_id = 'cccccccc-0000-0000-0000-000000001341'), 0, 'their consents are deleted with it');

select * from finish();
rollback;
