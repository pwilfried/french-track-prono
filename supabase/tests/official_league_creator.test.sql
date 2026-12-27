-- pgTAP: the player who created the official league does not run it (#2673): they remove nobody, do
-- not hand it over and do not delete it, their account included; an admin of the app keeps these
-- rights, and the creator has them back with the status gone.
-- Players: 1 admin of the app, 2 Nina (created league 8), 3 Leo and 4 Sam (members of 8), 5 Jade
-- (inactive, created league 9). Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(24);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('26730000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
-- « owner: members present », whoever asks; null once the league is deleted.
create function pg_temp.hands(p_n int) returns text language sql security definer as $$
  select o.pseudo || ': ' || (select string_agg(p.pseudo, ', ' order by p.pseudo)
                              from public.league_members m join public.profiles p on p.id = m.user_id
                              where m.league_id = l.id)
  from public.leagues l join public.profiles o on o.id = l.owner_id where l.id = pg_temp.p(p_n)
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int, text), pg_temp.hands(int)
  to authenticated;

-- The migration may have made one: it is set aside. The admin of the test is the oldest one.
update leagues set is_official = false where is_official;
insert into auth.users (id, email, last_sign_in_at)
select pg_temp.p(n), 'creator' || n || '-2673@example.test',
       now() - case when n = 5 then interval '90 days' else interval '0' end
from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at)
select pg_temp.p(n), (array['Admin', 'Nina', 'Leo', 'Sam', 'Jade'])[n] || '2673', now(), n = 1,
       case when n = 1 then '2000-01-01' else now() - interval '100 days' end
from generate_series(1, 5) n;
insert into leagues (id, name, owner_id, is_public) values
  (pg_temp.p(8), 'Auditeurs 2673', pg_temp.p(2), true),
  (pg_temp.p(9), 'Endormis 2673', pg_temp.p(5), true);
insert into league_members (league_id, user_id, role, joined_at) values
  (pg_temp.p(8), pg_temp.p(2), 'owner', now() - interval '9 days'),
  (pg_temp.p(8), pg_temp.p(3), 'member', now() - interval '8 days'),
  (pg_temp.p(8), pg_temp.p(4), 'member', now() - interval '7 days'),
  (pg_temp.p(9), pg_temp.p(5), 'owner', now() - interval '9 days'),
  (pg_temp.p(9), pg_temp.p(3), 'member', now() - interval '8 days');

-- 1. The creator, a player --------------------------------------------------------------------------
update leagues set is_official = true where id = pg_temp.p(8);
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select remove_league_member(pg_temp.p(8), pg_temp.p(4))$$, '42501', null,
  'the creator removes nobody from the official league');
select throws_ok($$select transfer_league(pg_temp.p(8), pg_temp.p(3))$$, '42501', null,
  'nor hands it over');
select throws_ok($$select leave_league(pg_temp.p(8))$$, 'FT138', null, 'nor leaves it');
select is(pg_temp.hands(8), 'Nina2673: Leo2673, Nina2673, Sam2673', 'a refusal changes nothing');
select pg_temp.act_as(4);
select lives_ok($$select leave_league(pg_temp.p(8))$$, 'a member still leaves it');
select pg_temp.act_as(3);
select leave_league(pg_temp.p(8));
select pg_temp.act_as(2);
select throws_ok($$select leave_league(pg_temp.p(8))$$, 'FT138', null,
  'the creator left alone does not delete it');
select is(pg_temp.hands(8), 'Nina2673: Nina2673', 'the official league is still there');

-- 2. The status gone, then back ---------------------------------------------------------------------
select pg_temp.act_as(3);
select rejoin_league(pg_temp.p(8));
select pg_temp.act_as(4);
select rejoin_league(pg_temp.p(8));
select pg_temp.act_as(1);
select admin_set_official_league(pg_temp.p(8), false);
select pg_temp.act_as(2);
select lives_ok($$select remove_league_member(pg_temp.p(8), pg_temp.p(4))$$,
  'without the status, its creator removes a member again');
select lives_ok($$select transfer_league(pg_temp.p(8), pg_temp.p(3))$$, 'and hands it over');
select is(pg_temp.hands(8), 'Leo2673: Leo2673, Nina2673', 'the league changed hands');

-- 3. An admin of the app who owns it ----------------------------------------------------------------
reset role;
update leagues set owner_id = pg_temp.p(1), is_official = true where id = pg_temp.p(8);
insert into league_members (league_id, user_id, role) values (pg_temp.p(8), pg_temp.p(1), 'owner');
set local role authenticated;
select pg_temp.act_as(1, 'aal1');
select throws_ok($$select remove_league_member(pg_temp.p(8), pg_temp.p(2))$$, '42501', null,
  'an admin without the second factor is a player like any other');
select pg_temp.act_as(1);
select lives_ok($$select remove_league_member(pg_temp.p(8), pg_temp.p(2))$$,
  'an admin removes a member of the official league they own');
select throws_ok($$select leave_league(pg_temp.p(8))$$, '2BP01', null,
  'and hands it over before leaving');
select lives_ok($$select transfer_league(pg_temp.p(8), pg_temp.p(3))$$, 'as they may');
select is(pg_temp.hands(8), 'Leo2673: Admin2673, Leo2673', 'to a player');

-- 4. « Annuler » a naming once the league is official -------------------------------------------------
create temp table line as select admin_set_league_admin(pg_temp.p(9), pg_temp.p(3)) as id;
select admin_set_official_league(pg_temp.p(9), true);
select throws_ok($$select admin_undo_action((select id from line))$$, 'FT070', null,
  'a naming is not undone once the league is official');
select is(pg_temp.hands(9), 'Leo2673: Jade2673, Leo2673', 'nothing changed');
select admin_set_official_league(pg_temp.p(9), false);
select lives_ok($$select admin_undo_action((select id from line))$$, 'it is, without the status');
select is(pg_temp.hands(9), 'Jade2673: Jade2673, Leo2673', 'and the former admin is back');

-- 5. The account of the creator is deleted ------------------------------------------------------------
select admin_set_official_league(pg_temp.p(9), true);
select leave_league(pg_temp.p(8));
reset role;
select private.delete_account(pg_temp.p(5));
select is(pg_temp.hands(9), 'Leo2673: Leo2673', 'the official league goes to its oldest member');
insert into league_memberships (league_id, user_id, joined_at, left_at)
values (pg_temp.p(9), pg_temp.p(1), now() - interval '6 days', now() - interval '5 days');
select private.delete_account(pg_temp.p(3));
select is(pg_temp.hands(9), 'Admin2673: Admin2673',
  'without another member, to the first admin of the app: it is never deleted');
select is((select role::text from league_members where league_id = pg_temp.p(9)), 'owner',
  'who is its creator among the members');
select is((select count(*)::int from league_member_absences where league_id = pg_temp.p(9)), 1,
  'and whose absence still does not count');
select is(pg_temp.hands(8), null, 'any other league without a member goes with the account');

select * from finish();
rollback;
