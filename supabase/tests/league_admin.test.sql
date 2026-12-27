-- pgTAP: the file of a league and its new admin when the one in place is inactive (#1326).
-- Players: 1 admin of the app, 2 Nina (created the league, inactive), 3 Leo (active), 4 Sam
-- (active, suspended), 5 Jade (inactive), 6 Hugo (active, not a member), 7 Max (left the league).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(47);

create function pg_temp.p(p_n int) returns uuid language sql immutable as $$
  select ('13260000-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
-- What the tables hold, whoever asks: « owner / roles of 2, 3 ».
create function pg_temp.hands() returns text language sql security definer as $$
  select (select pseudo from public.profiles where id = l.owner_id) || ' / '
      || (select string_agg(m.role::text, ', ' order by m.user_id)
          from public.league_memberships m
          where m.league_id = l.id and m.user_id in (pg_temp.p(2), pg_temp.p(3)))
  from public.leagues l where l.id = pg_temp.p(8)
$$;
create function pg_temp.member(p_n int) returns jsonb language sql as $$
  select m from jsonb_array_elements(admin_league_file(pg_temp.p(8)) -> 'members') m
  where m ->> 'user_id' = pg_temp.p(p_n)::text
$$;
grant execute on function pg_temp.p(int), pg_temp.act_as(int), pg_temp.hands(), pg_temp.member(int)
  to authenticated, anon;

insert into auth.users (id, email)
select pg_temp.p(n), 'heir' || n || '-1326@example.test' from generate_series(1, 7) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at)
select pg_temp.p(n),
       (array['Admin1326', 'Nina1326', 'Leo1326', 'Sam1326', 'Jade1326', 'Hugo1326', 'Max1326'])[n],
       now(), n = 1, now() - interval '52 days'
from generate_series(1, 7) n;
-- Nina and Jade did nothing since; the others came back.
update auth.users set last_sign_in_at = now() - interval '2 days'
where id in (pg_temp.p(3), pg_temp.p(4), pg_temp.p(6), pg_temp.p(7));
insert into player_sanctions (user_id, kind, reason, ends_at)
values (pg_temp.p(4), 'suspension', 'Spam', now() + interval '7 days');
-- League 8 is Nina's.
insert into leagues (id, name, owner_id) values (pg_temp.p(8), 'Foulées 1326', pg_temp.p(2));
insert into league_memberships (league_id, user_id, role, left_at)
select pg_temp.p(8), pg_temp.p(n), (case n when 2 then 'owner' else 'member' end)::league_role,
       case n when 7 then now() end
from unnest(array[2, 3, 4, 5, 7]) n;
with c as (
  insert into competitions (slug, name, starts_on, ends_on)
  values ('test-heir-1326', 'Test heir', current_date + 30, current_date + 31) returning id
)
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, 'test-heir-1326-100m', '100 m', 'F', now() + interval '30 days', now() + interval '30 days'
from c;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, (select id from athletes order by id limit 3) a
where e.slug = 'test-heir-1326-100m';
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.p(3), e.id, e.competition_id, a.three[1], a.three[2], a.three[3]
from (select id, competition_id from events where slug = 'test-heir-1326-100m') e,
     (select array_agg(id) as three from (select id from athletes order by id limit 3) x) a;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/heir-' || n, pg_temp.p(n), 'key', 'auth'
from generate_series(1, 6) n;

-- 1. Rights ----------------------------------------------------------------------------------------
set local role anon;
select throws_ok($$select admin_league_file(pg_temp.p(8))$$, '42501', null,
  'a visitor reads no file');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3))$$, '42501', null,
  'nor names an admin');
select throws_ok($$select * from admin_list_leagues()$$, '42501', null, 'nor lists the leagues');
reset role;
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok($$select admin_league_file(pg_temp.p(8))$$, '42501', null,
  'a member reads no file');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3))$$, '42501', null,
  'nor takes the league');
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(1),
  'role', 'authenticated', 'aal', 'aal1')::text, true);
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3))$$, '42501', null,
  'an admin without the second factor names nobody');
reset role;
select ok(not has_function_privilege('authenticated', f, 'execute'), f || ' is for the server only')
from unnest(array['private.is_idle(uuid)', 'private.hand_league_over(uuid, uuid, uuid)',
  'private.undo_league_admin(admin_actions)', 'private.league_admin_due(timestamptz)']) f;

-- 2. The list and the file ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(1);
select is((select owner_idle from admin_list_leagues() where league_id = pg_temp.p(8)), true,
  'the list says that the admin of the league is inactive');
select is(admin_league_file(pg_temp.p(9)), null, 'an unknown league has no file');
select is((select f ->> 'name' || ' ' || (f ->> 'closed') || ' ' || (f ->> 'reports') || ' '
             || jsonb_array_length(f -> 'members')
           from admin_league_file(pg_temp.p(8)) f), 'Foulées 1326 false 0 4',
  'the file gives the league and its members present');
select is(admin_league_file(pg_temp.p(8)) ->> 'owner_id', pg_temp.p(2)::text, 'with its admin');
select ok((pg_temp.member(2) ->> 'idle')::boolean, 'Nina is inactive');
select ok(not (pg_temp.member(3) ->> 'idle')::boolean, 'Leo is not');
select is((pg_temp.member(3) ->> 'predictions')::int, 1, 'Leo made one prediction lately');
select ok((pg_temp.member(4) ->> 'suspended')::boolean, 'Sam is suspended');
select is((pg_temp.member(2) ->> 'last_active_at')::timestamptz, now() - interval '52 days',
  'the last activity is given');

-- 3. Naming ------------------------------------------------------------------------------------------
select throws_ok($$select admin_set_league_admin(pg_temp.p(9), pg_temp.p(3))$$, 'P0002', null,
  'an unknown league is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(6))$$, 'P0002', null,
  'a player outside the league is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(7))$$, 'P0002', null,
  'a member gone is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), null)$$, 'P0002', null,
  'nobody is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(4))$$, 'FT136', null,
  'a suspended member is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(5))$$, 'FT136', null,
  'an inactive member is refused');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(2))$$, 'FT136', null,
  'the inactive admin is not named again');
select is(pg_temp.hands(), 'Nina1326 / owner, member', 'a refusal changes nothing');

create temp table line as select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3)) as id;
select is(pg_temp.hands(), 'Leo1326 / member, owner', 'Leo has the league, Nina stays a member');
select is((select owner_idle from admin_list_leagues() where league_id = pg_temp.p(8)), false,
  'the league leaves the filter');
select results_eq(
  $$select action, before ->> 'league_admin', after ->> 'league_admin', reversible
    from admin_actions where id = (select id from line)$$,
  $$values ('moderate_league', 'Nina1326', 'Leo1326', true)$$,
  'one line of the Historique, that can be undone');
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3))$$, 'FT135', null,
  'a second tap finds an active admin');
select pg_temp.act_as(3);
select lives_ok($$select regenerate_league_code(pg_temp.p(8))$$,
  'the new admin changes the invite code');
select pg_temp.act_as(2);
select throws_ok($$select regenerate_league_code(pg_temp.p(8))$$, '42501', null,
  'the former one no longer does');
reset role;

-- 4. The notification --------------------------------------------------------------------------------
select results_eq(
  $$select payload ->> 'league_name', payload ->> 'pseudo', (payload ->> 'named')::boolean
    from private.push_judged() where kind = 'league_admin' and user_id = pg_temp.p(3)$$,
  $$values ('Foulées 1326', 'Leo1326', true)$$, 'the new admin is told');
select is((select (payload ->> 'named')::boolean from private.push_judged()
           where kind = 'league_admin' and user_id = pg_temp.p(2)), false,
  'the former one too, that it is no longer them');
select is((select count(*)::int from private.league_admin_due()
           where user_id in (pg_temp.p(1), pg_temp.p(4), pg_temp.p(5))), 0, 'nobody else');
select is((select count(*)::int from private.league_admin_due(now() + interval '25 hours')
           where user_id = pg_temp.p(3)), 0, 'nothing a day later');
insert into reminder_settings (user_id, league) values (pg_temp.p(2), false);
select is((select count(*)::int from private.league_admin_due() where user_id = pg_temp.p(2)), 0,
  'nothing with « Ligues » off');
insert into reminder_log (user_id, kind, evening, ref)
select user_id, kind, evening, ref from private.league_admin_due() where user_id = pg_temp.p(3);
select is((select count(*)::int from private.league_admin_due() where user_id = pg_temp.p(3)), 0,
  'told once');
delete from reminder_log where user_id = pg_temp.p(3);

-- 5. « Annuler » -------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(3);
select throws_ok($$select admin_undo_action((select id from line))$$, '42501', null,
  'a player undoes nothing');
select pg_temp.act_as(1);
reset role;
update league_memberships set left_at = now() where league_id = pg_temp.p(8)
  and user_id = pg_temp.p(2);
set local role authenticated;
select throws_ok($$select admin_undo_action((select id from line))$$, 'FT070', null,
  'not undone once the former admin has left');
reset role;
update league_memberships set left_at = null where league_id = pg_temp.p(8)
  and user_id = pg_temp.p(2);
set local role authenticated;
select lives_ok($$select admin_undo_action((select id from line))$$, 'the admin undoes it');
select is(pg_temp.hands(), 'Nina1326 / owner, member', 'Nina has her league back');
select throws_ok($$select admin_undo_action((select id from line))$$, 'FT069', null,
  'undone only once');
reset role;
select is((select count(*)::int from private.league_admin_due()
           where user_id in (pg_temp.p(2), pg_temp.p(3))), 0, 'nobody is told once undone');

-- 6. The official league belongs to the team ---------------------------------------------------------
update leagues set is_official = false where is_official;
update leagues set is_official = true where id = pg_temp.p(8);
set local role authenticated;
select throws_ok($$select admin_set_league_admin(pg_temp.p(8), pg_temp.p(3))$$, 'FT135', null,
  'the official league keeps its admin');
select is((select owner_idle from admin_list_leagues() where league_id = pg_temp.p(8)), false,
  'and is never listed as waiting for one');

select * from finish();
rollback;
