-- pgTAP: « 💡 Une idée pour l'app ? » and « 📬 Boîte à idées » (#1349). A player sends and reads
-- their own suggestions only, five a day; only an admin reads them all and changes the status,
-- kept in the admin log; the author is told once when it is done; the rows go with the account.
begin;
select plan(26);

insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-000000001349', 'jade@example.test'),
  ('dddddddd-0000-0000-0000-000000001350', 'kim@example.test'),
  ('dddddddd-0000-0000-0000-000000001351', 'admin-1349@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('dddddddd-0000-0000-0000-000000001349', 'Jade', now(), false),
  ('dddddddd-0000-0000-0000-000000001350', 'Kim', now(), false),
  ('dddddddd-0000-0000-0000-000000001351', 'Admin1349', now(), true);
-- Jade has a device and the « FrenchTrack » family on.
insert into push_subscriptions (endpoint, user_id, p256dh, auth) values
  ('https://push.example.test/notify-jade', 'dddddddd-0000-0000-0000-000000001349', 'k', 'a');
insert into reminder_settings (user_id, frenchtrack) values
  ('dddddddd-0000-0000-0000-000000001349', true);

create function pg_temp.told() returns int language sql as $$
  select count(*)::int from private.reminder_due()
  where user_id = 'dddddddd-0000-0000-0000-000000001349' and kind = 'suggestion_done'
$$;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001349","role":"authenticated","aal":"aal2"}', true);

-- Jade sends a suggestion.
select lives_ok(
  $$select send_suggestion('idea', '  Un mode sombre pour le Manager  ', '/manager')$$,
  'a player sends a suggestion');
select is((select body from suggestions), 'Un mode sombre pour le Manager', 'the text is trimmed');
select is((select status from suggestions), 'received', 'a new suggestion is received');
select lives_ok($$select send_suggestion('bug', 'Le bouton ne répond pas', '  ')$$,
  'the page may be left empty');
select is((select count(*)::int from suggestions where page is null), 1, 'an empty page is none');

select throws_ok($$select send_suggestion('idea', 'Trop cour', null)$$,
  '22023', null, 'a text under 10 characters is refused');
select throws_ok($$select send_suggestion('idea', repeat('a', 1001), null)$$,
  '22023', null, 'a text over 1 000 characters is refused');
select throws_ok($$select send_suggestion('rant', 'Une idée assez longue', null)$$,
  '22023', null, 'an unknown kind is refused');
select throws_ok($$select send_suggestion('idea', 'Une idée assez longue', repeat('p', 201))$$,
  '22023', null, 'a page over 200 characters is refused');
select throws_ok(
  $$insert into suggestions (user_id, kind, body)
    values ('dddddddd-0000-0000-0000-000000001349', 'idea', 'Écrite en direct')$$,
  '42501', null, 'no direct insert through the API');
select throws_ok(
  $$update suggestions set status = 'done'$$,
  '42501', null, 'a player cannot change a status');

-- Five a day: the sixth is refused.
select send_suggestion('other', 'Troisième message du jour', null);
select send_suggestion('other', 'Quatrième message du jour', null);
select lives_ok($$select send_suggestion('other', 'Cinquième message du jour', null)$$,
  'the fifth suggestion of the day is accepted');
select throws_ok($$select send_suggestion('other', 'Sixième message du jour', null)$$,
  'FT065', null, 'the sixth suggestion of the day is refused');

-- Kim reads none of Jade's suggestions, and cannot read the inbox.
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001350","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from suggestions), 0, 'a player reads only their own suggestions');
select throws_ok($$select * from admin_suggestions()$$, '42501', null,
  'a player cannot read the inbox');
select throws_ok(
  $$select admin_set_suggestion_status(
      (select id from suggestions limit 1), 'done', null)$$,
  '42501', null, 'a player cannot change a status');

-- The admin reads them all, with the pseudo, and changes the status with a reply.
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001351","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from admin_suggestions() where pseudo = 'Jade'), 5,
  'an admin reads every suggestion, with the pseudo');
select throws_ok(
  $$select admin_set_suggestion_status(
      (select id from suggestions where page = '/manager'), 'done', repeat('r', 281))$$,
  '22023', null, 'a reply over 280 characters is refused');
select throws_ok(
  $$select admin_set_suggestion_status(gen_random_uuid(), 'done', null)$$,
  'FT066', null, 'an unknown suggestion is refused');
select lives_ok(
  $$select admin_set_suggestion_status(
      (select id from suggestions where page = '/manager'), 'done', 'C''est en ligne !')$$,
  'an admin marks a suggestion done, with a reply');
select is((select count(*)::int from admin_actions where action = 'review_suggestion'
           and payload ->> 'from' = 'received' and payload ->> 'to' = 'done'), 1,
  'the change is kept in the admin log');

-- Jade reads the status and the reply, and is told once.
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001349","role":"authenticated","aal":"aal2"}', true);
select is((select reply from suggestions where page = '/manager'), 'C''est en ligne !',
  'the author reads the reply');
reset role;
select is(pg_temp.told(), 1, 'the author is told when the suggestion is done');
select private.reminder_mark_sent((
  select jsonb_agg(jsonb_build_object('user_id', user_id, 'kind', kind, 'evening', evening, 'ref', ref))
  from private.reminder_due() where kind = 'suggestion_done'));
select is(pg_temp.told(), 0, 'once only');

-- Back to planned, then done again: not told twice.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001351","role":"authenticated","aal":"aal2"}', true);
select admin_set_suggestion_status((select id from suggestions where page = '/manager'), 'planned');
select admin_set_suggestion_status((select id from suggestions where page = '/manager'), 'done');
reset role;
select is(pg_temp.told(), 0, 'a suggestion done again is not told again');

-- The suggestions go with the account.
-- A live session, asked by delete_my_account() (#2381).
insert into auth.sessions (id, user_id) values ('dddddddd-0000-0000-0000-000000001349', 'dddddddd-0000-0000-0000-000000001349');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"dddddddd-0000-0000-0000-000000001349","session_id":"dddddddd-0000-0000-0000-000000001349","role":"authenticated","aal":"aal2"}', true);
select delete_my_account();
reset role;
select is((select count(*)::int from suggestions
  where user_id = 'dddddddd-0000-0000-0000-000000001349'), 0,
  'the suggestions are deleted with the account');

select * from finish();
rollback;
