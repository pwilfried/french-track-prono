-- pgTAP: the admin makes a public league the official one, or takes the status away (#1327).
-- Players: 1 admin of the app, 2 Nina (owns leagues 3, 4, 5 and 6), 7 Hugo (a member of none).
-- Leagues: 3 and 4 public, 5 private, 6 public and closed. Run with `supabase test db`. Everything
-- is rolled back at the end.
begin;
select plan(38);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('13270000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- The name of the official league, whoever asks.
create function pg_temp.official() returns text language sql security definer as $$
  select name from public.leagues where is_official
$$;
create function pg_temp.members(p_n int) returns bigint language sql security definer as $$
  select count(*) from public.league_members where league_id = pg_temp.p(p_n)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.official(),
  pg_temp.members(int) to authenticated, anon;

-- The migration may have made one: it is set aside.
update leagues set is_official = false where is_official;
insert into auth.users (id, email)
select pg_temp.p(n), 'switch' || n || '-1327@example.test' from unnest(array[1, 2, 7]) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  (pg_temp.p(1), 'Admin1327', now(), true), (pg_temp.p(2), 'Nina1327', now(), false),
  (pg_temp.p(7), 'Hugo1327', now(), false);
insert into leagues (id, name, owner_id, is_public, closed_at) values
  (pg_temp.p(3), 'Auditeurs 1327', pg_temp.p(2), true, null),
  (pg_temp.p(4), 'Lievres 1327', pg_temp.p(2), true, null),
  (pg_temp.p(5), 'Amis 1327', pg_temp.p(2), false, null),
  (pg_temp.p(6), 'Finie 1327', pg_temp.p(2), true, null);
insert into league_members (league_id, user_id, role)
select pg_temp.p(n), pg_temp.p(2), 'owner' from generate_series(3, 6) n;
update leagues set closed_at = now() where id = pg_temp.p(6);
-- League 3 is full: 200 members with Nina.
insert into auth.users (id, email)
select gen_random_uuid(), 'crowd-1327-' || i || '@example.test' from generate_series(1, 199) i;
insert into profiles (id, pseudo, age_confirmed_at)
select id, 'Foule ' || split_part(split_part(email, '@', 1), '-', 3) || ' 1327', now()
from auth.users where email like 'crowd-1327-%@example.test';
insert into league_members (league_id, user_id)
select pg_temp.p(3), id from auth.users where email like 'crowd-1327-%@example.test';

-- 1. Rights ----------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select admin_set_official_league(pg_temp.p(3), true)$$, '42501', null,
  'a visitor makes no league official');
reset role;
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select admin_set_official_league(pg_temp.p(3), true)$$, '42501', null,
  'a player does not make their own league official');
update leagues set is_official = true where id = pg_temp.p(3);
select is(pg_temp.official(), null, 'nor by writing in the table');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(1),
  'role', 'authenticated', 'aal', 'aal1')::text, true);
select throws_ok($$select admin_set_official_league(pg_temp.p(3), true)$$, '42501', null,
  'nor does an admin without the second factor');
reset role;
select ok(not has_function_privilege('authenticated', f, 'execute'), f || ' is for the server only')
from unnest(array['private.lock_official_league()', 'private.move_official_league(uuid)',
  'private.undo_official_league(admin_actions)']) f;

-- 2. Which leagues ---------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(1);
select throws_ok($$select admin_set_official_league(pg_temp.p(9), true)$$, 'P0002', null,
  'an unknown league is refused');
select throws_ok($$select admin_set_official_league(pg_temp.p(3), null)$$, '22023', null,
  'on or off, never nothing');
select throws_ok($$select admin_set_official_league(pg_temp.p(5), true)$$, 'FT137', null,
  'a private league is refused');
select throws_ok($$select admin_set_official_league(pg_temp.p(6), true)$$, 'FT137', null,
  'a closed league is refused');
select is(pg_temp.official(), null, 'a refusal changes nothing');

-- 3. On: one at a time -----------------------------------------------------------------------------
create temp table lines (step text, result jsonb);
insert into lines values ('first', admin_set_official_league(pg_temp.p(3), true));
select is(pg_temp.official(), 'Auditeurs 1327', 'the public league is the official one');
select is((select result -> 'former' from lines where step = 'first'), 'null'::jsonb,
  'no league lost the status');
select is((select is_official from admin_list_leagues() where league_id = pg_temp.p(3)), true,
  'the list of the back-office says so');
select is(admin_set_official_league(pg_temp.p(3), true), null, 'a second tap changes nothing');
select is(admin_set_official_league(pg_temp.p(4), false), null,
  'nor does taking the status from a league without it');
reset role;
select is((select count(*)::int from admin_actions
           where payload ->> 'action' = 'set_official' and admin_id = pg_temp.p(1)), 1,
  'and writes no line in the Historique');

-- Beyond 200 members, as long as it is official.
set local role authenticated;
select pg_temp.act_as(7);
select lives_ok($$select join_public_league(pg_temp.p(3))$$,
  'a player joins the full league once it is official');
select pg_temp.act_as(2);
select throws_ok($$select close_league(pg_temp.p(3))$$, '42501', null,
  'its creator no longer closes the official league');
select throws_ok($$select reopen_league(pg_temp.p(3))$$, '42501', null, 'nor opens it again');
select throws_ok($$select regenerate_league_code(pg_temp.p(3))$$, '42501', null,
  'nor changes its code');

select pg_temp.act_as(1);
insert into lines values ('second', admin_set_official_league(pg_temp.p(4), true));
select is(pg_temp.official(), 'Lievres 1327', 'another league takes the status');
select is((select result ->> 'former' from lines where step = 'second'), 'Auditeurs 1327',
  'the answer names the league that lost it');
select results_eq(
  $$select action, before ->> 'official_league', after ->> 'official_league', reversible
    from admin_actions where id = (select (result ->> 'line')::uuid from lines where step = 'second')$$,
  $$values ('moderate_league', 'Auditeurs 1327', 'Lievres 1327', true)$$,
  'one line of the Historique, that can be undone');

-- 4. The league that lost the status ---------------------------------------------------------------
select is(pg_temp.members(3), 201::bigint, 'the league keeps all its members, beyond 200');
reset role;
delete from league_members where league_id = pg_temp.p(3) and user_id = pg_temp.p(7);
set local role authenticated;
select pg_temp.act_as(7);
select throws_ok($$select join_public_league(pg_temp.p(3))$$, '54000', null,
  'but lets nobody in while it is full');
select pg_temp.act_as(2);
select lives_ok($$select close_league(pg_temp.p(3))$$, 'its creator closes it again');
select lives_ok($$select reopen_league(pg_temp.p(3))$$, 'and opens it');

-- 5. « Annuler » -----------------------------------------------------------------------------------
select throws_ok($$select admin_undo_action((select (result ->> 'line')::uuid from lines
  where step = 'second'))$$, '42501', null, 'a player undoes nothing');
select pg_temp.act_as(1);
select throws_ok($$select admin_undo_action((select (result ->> 'line')::uuid from lines
  where step = 'first'))$$, 'FT070', null, 'an older change is not undone over a newer one');
select lives_ok($$select admin_undo_action((select (result ->> 'line')::uuid from lines
  where step = 'second'))$$, 'the admin undoes it');
select is(pg_temp.official(), 'Auditeurs 1327', 'the former league has the status back');

-- Off, then undone; not undone once the league is closed.
insert into lines values ('off', admin_set_official_league(pg_temp.p(3), false));
select is(pg_temp.official(), null, 'the status can be taken away: no official league');
select lives_ok($$select admin_undo_action((select (result ->> 'line')::uuid from lines
  where step = 'off'))$$, 'and given back');
select is(pg_temp.official(), 'Auditeurs 1327', 'the league is official again');
insert into lines values ('closed', admin_set_official_league(pg_temp.p(3), false));
select close_league(pg_temp.p(3));
select throws_ok($$select admin_undo_action((select (result ->> 'line')::uuid from lines
  where step = 'closed'))$$, 'FT070', null, 'not undone once the league is closed');
select is(pg_temp.official(), null, 'nothing is half undone');

select * from finish();
rollback;
