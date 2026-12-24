-- pgTAP: « Podium à vérifier » (#1316). The admin reads the suspect groups of a league, computed
-- from the predictions only (same podium at the same minute on several events, accounts created
-- the same day); « Rien à reprocher » stops flagging the group, once, and is undone from the
-- Historique. Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(22);

insert into auth.users (id, email) values
  ('13162000-0000-0000-0000-000000000001', 'flag-a@example.test'),
  ('13162000-0000-0000-0000-000000000002', 'flag-b@example.test'),
  ('13162000-0000-0000-0000-000000000003', 'flag-c@example.test'),
  ('13162000-0000-0000-0000-000000000004', 'flag-fair@example.test'),
  ('13162000-0000-0000-0000-000000000005', 'flag-admin@example.test'),
  ('13162000-0000-0000-0000-000000000006', 'flag-outsider@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin, created_at) values
  ('13162000-0000-0000-0000-000000000001', 'Flag Alpha', now(), false, '2026-01-05 09:00+01'),
  ('13162000-0000-0000-0000-000000000002', 'Flag Bravo', now(), false, '2026-01-05 12:00+01'),
  ('13162000-0000-0000-0000-000000000003', 'Flag Charlie', now(), false, '2026-01-05 23:30+01'),
  ('13162000-0000-0000-0000-000000000004', 'Flag Loyal', now(), false, '2025-03-01 10:00+01'),
  ('13162000-0000-0000-0000-000000000005', 'Flag Arbitre', now(), true, '2025-03-01 10:00+01'),
  ('13162000-0000-0000-0000-000000000006', 'Flag Dehors', now(), false, '2026-01-05 10:00+01');

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- A competition ahead, its four events still open.
create temp table s (season int);
insert into s select season_of(current_date + 2);
grant select on s to authenticated;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('1316c200-0000-0000-0000-000000000001', 'test-flags', 'Meeting signaux', current_date + 1,
   current_date + 2);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('1316e200-0000-0000-0000-00000000000' || n)::uuid, '1316c200-0000-0000-0000-000000000001',
       'test-flags-' || n, '100 m', 'F', now() + interval '2 days', now() + interval '1 day'
from generate_series(1, 4) n;
insert into athletes (id, slug, name, country_code, gender)
select ('1316a200-0000-0000-0000-00000000000' || n)::uuid, 'test-flags-a' || n, 'Signal ' || n,
       'FRA', 'F'
from generate_series(1, 4) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.slug like 'test-flags-%' and a.slug like 'test-flags-a%';
insert into leagues (id, name, owner_id) values
  ('13163000-0000-0000-0000-000000000001', 'Ligue signaux', '13162000-0000-0000-0000-000000000004');
insert into league_memberships (league_id, user_id, role, joined_at)
select '13163000-0000-0000-0000-000000000001', u,
       case when u = '13162000-0000-0000-0000-000000000004'::uuid then 'owner' else 'member' end::league_role,
       '2000-01-01'
from unnest(array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000002',
                  '13162000-0000-0000-0000-000000000003', '13162000-0000-0000-0000-000000000004']::uuid[]) u;
insert into league_competitions (league_id, competition_id) values
  ('13163000-0000-0000-0000-000000000001', '1316c200-0000-0000-0000-000000000001');

-- Alpha, Bravo and Charlie: 1-2-3 on the four events. The fair player too, on the first three.
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select u, e.id, e.competition_id, '1316a200-0000-0000-0000-000000000001',
       '1316a200-0000-0000-0000-000000000002', '1316a200-0000-0000-0000-000000000003'
from events e, unnest(array['13162000-0000-0000-0000-000000000001',
                            '13162000-0000-0000-0000-000000000002',
                            '13162000-0000-0000-0000-000000000003',
                            '13162000-0000-0000-0000-000000000004']::uuid[]) u
where e.slug like 'test-flags-%'
  and not (u = '13162000-0000-0000-0000-000000000004' and e.slug = 'test-flags-4');
-- The minute of each pick: the three at 20:15 every time, the fair player at 20:15 twice only.
update predictions p set updated_at = '2026-06-01 20:15:10+02'::timestamptz + right(e.slug, 1)::int * interval '1 day'
from events e
where e.id = p.event_id and e.slug like 'test-flags-%'
  and (p.user_id <> '13162000-0000-0000-0000-000000000004' or e.slug in ('test-flags-1', 'test-flags-2'));
update predictions p set updated_at = updated_at + interval '40 seconds'
where p.user_id = '13162000-0000-0000-0000-000000000002';
update predictions p set updated_at = '2026-06-01 08:00+02'
from events e
where e.id = p.event_id and e.slug = 'test-flags-3'
  and p.user_id = '13162000-0000-0000-0000-000000000004';
-- Charlie differs on the last event: another podium.
alter table predictions disable trigger trg_prediction_lock;
update predictions p set p3 = '1316a200-0000-0000-0000-000000000004'
from events e
where e.id = p.event_id and e.slug = 'test-flags-4'
  and p.user_id = '13162000-0000-0000-0000-000000000003';
alter table predictions enable trigger trg_prediction_lock;

-- Two players of another league who agree by chance: the same podium at the same minute on 3
-- events of the 5 they both predicted, under 2 in 3.
insert into auth.users (id, email) values
  ('13162000-0000-0000-0000-000000000007', 'flag-luck-1@example.test'),
  ('13162000-0000-0000-0000-000000000008', 'flag-luck-2@example.test');
insert into profiles (id, pseudo, age_confirmed_at, created_at) values
  ('13162000-0000-0000-0000-000000000007', 'Flag Hasard Un', now(), '2026-01-05 09:00+01'),
  ('13162000-0000-0000-0000-000000000008', 'Flag Hasard Deux', now(), '2026-01-05 09:00+01');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('1316e200-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid,
       '1316c200-0000-0000-0000-000000000001', 'test-luck-' || n, '200 m', 'F',
       now() + interval '2 days', now() + interval '1 day'
from generate_series(1, 5) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.slug like 'test-luck-%' and a.slug like 'test-flags-a%';
insert into leagues (id, name, owner_id) values
  ('13163000-0000-0000-0000-000000000002', 'Ligue hasard', '13162000-0000-0000-0000-000000000007');
insert into league_memberships (league_id, user_id, role, joined_at) values
  ('13163000-0000-0000-0000-000000000002', '13162000-0000-0000-0000-000000000007', 'owner', '2000-01-01'),
  ('13163000-0000-0000-0000-000000000002', '13162000-0000-0000-0000-000000000008', 'member', '2000-01-01');
insert into league_competitions (league_id, competition_id) values
  ('13163000-0000-0000-0000-000000000002', '1316c200-0000-0000-0000-000000000001');
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select u, e.id, e.competition_id, '1316a200-0000-0000-0000-000000000001',
       '1316a200-0000-0000-0000-000000000002',
       case when u = '13162000-0000-0000-0000-000000000008'::uuid and e.slug in ('test-luck-4', 'test-luck-5')
            then '1316a200-0000-0000-0000-000000000004'::uuid
            else '1316a200-0000-0000-0000-000000000003'::uuid end
from events e, unnest(array['13162000-0000-0000-0000-000000000007',
                            '13162000-0000-0000-0000-000000000008']::uuid[]) u
where e.slug like 'test-luck-%';
update predictions p set updated_at = '2026-06-02 21:00+02'
where p.user_id in ('13162000-0000-0000-0000-000000000007', '13162000-0000-0000-0000-000000000008');

-- 1. Rights ---------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'admin_podium_flags(int)', 'execute')
          and not has_function_privilege('anon', 'admin_dismiss_podium_flag(uuid, int, uuid[])', 'execute'),
  'a visitor neither reads nor dismisses the podium flags');
select ok(
  not has_function_privilege('authenticated', 'private.undo_podium_flag_dismissal(admin_actions)', 'execute'),
  'the undo helper is for the database only');
select ok(
  (select bool_and(prosecdef and 'search_path=public' = any(proconfig)) from pg_proc
   where oid in ('public.admin_podium_flags(int)'::regprocedure,
                 'public.admin_dismiss_podium_flag(uuid, int, uuid[])'::regprocedure,
                 'private.undo_podium_flag_dismissal(admin_actions)'::regprocedure)),
  'the podium flag functions are security definer with a fixed search_path');

set local role authenticated;
select act_as('13162000-0000-0000-0000-000000000004');
select throws_ok($$select * from admin_podium_flags((select season from s))$$, '42501', null,
  'the creator of the league is not an admin: no flags');
select throws_ok(
  $$select admin_dismiss_podium_flag('13163000-0000-0000-0000-000000000001', (select season from s),
    array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000002']::uuid[])$$,
  '42501', null, 'nor a dismissal');

-- 2. The signals ----------------------------------------------------------------------------------
select act_as('13162000-0000-0000-0000-000000000005');
select results_eq(
  $$select league_id, user_ids, same_events, events, same_day
    from admin_podium_flags((select season from s))
    where league_id = '13163000-0000-0000-0000-000000000001'$$,
  $$values ('13163000-0000-0000-0000-000000000001'::uuid,
            array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000002',
                  '13162000-0000-0000-0000-000000000003']::uuid[], 3, 4, true)$$,
  'the three accounts with the same podiums at the same minute are one group; the fair player is not in it');
select is(
  (select pseudos from admin_podium_flags((select season from s))
   where league_id = '13163000-0000-0000-0000-000000000001'),
  array['Flag Alpha', 'Flag Bravo', 'Flag Charlie'],
  'the group comes with its pseudos, in the order of its accounts');
select is(
  (select league_name from admin_podium_flags((select season from s))
   where league_id = '13163000-0000-0000-0000-000000000001'),
  'Ligue signaux', 'and its league');
select is((select count(*)::int from admin_podium_flags((select season from s))
           where league_id = '13163000-0000-0000-0000-000000000002'), 0,
  'two players with the same podium at the same minute on 3 events of 5 are not flagged');
select throws_ok($$select * from admin_podium_flags(1900)$$, '22023', null,
  'a season out of bounds: refused');

-- A member excluded from the league's ranking of the season is left out of the signals.
create temp table exclusion (id uuid);
grant all on exclusion to authenticated;
insert into exclusion select admin_exclude_from_ranking(
  array['13162000-0000-0000-0000-000000000003']::uuid[], '13163000-0000-0000-0000-000000000001',
  (select season from s), 'multi_account');
select results_eq(
  $$select user_ids, same_events, events from admin_podium_flags((select season from s))
    where league_id = '13163000-0000-0000-0000-000000000001'$$,
  $$values (array['13162000-0000-0000-0000-000000000001',
                  '13162000-0000-0000-0000-000000000002']::uuid[], 4, 4)$$,
  'an excluded member is out of the group');
select admin_undo_action((select id from exclusion));

-- 3. Bounded input of « Rien à reprocher » --------------------------------------------------------
select throws_ok(
  $$select admin_dismiss_podium_flag('13163000-0000-0000-0000-000000000001', (select season from s),
    array['13162000-0000-0000-0000-000000000001']::uuid[])$$,
  '22023', null, 'one account is not a group: refused');
select throws_ok(
  $$select admin_dismiss_podium_flag(null, (select season from s),
    array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000002']::uuid[])$$,
  '22023', null, 'no league: refused');
select throws_ok(
  $$select admin_dismiss_podium_flag('13163000-0000-0000-0000-000000000001', (select season from s),
    array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000006']::uuid[])$$,
  'P0002', null, 'an account out of the league: refused');

-- 4. « Rien à reprocher », then its undo ----------------------------------------------------------
create temp table line (id uuid);
grant all on line to authenticated;
insert into line select admin_dismiss_podium_flag('13163000-0000-0000-0000-000000000001',
  (select season from s),
  array['13162000-0000-0000-0000-000000000003', '13162000-0000-0000-0000-000000000001',
        '13162000-0000-0000-0000-000000000002']::uuid[]);
select is((select count(*)::int from admin_podium_flags((select season from s))
           where league_id = '13163000-0000-0000-0000-000000000001'), 0,
  'a group dismissed is no longer flagged');
select throws_ok(
  $$select admin_dismiss_podium_flag('13163000-0000-0000-0000-000000000001', (select season from s),
    array['13162000-0000-0000-0000-000000000001', '13162000-0000-0000-0000-000000000002',
          '13162000-0000-0000-0000-000000000003']::uuid[])$$,
  'FT102', null, 'a group is dismissed once');
select is(
  (select jsonb_build_array(action, reversible, payload -> 'pseudos', payload ->> 'league_name')
   from admin_actions where id = (select id from line)),
  jsonb_build_array('dismiss_podium_flag', true,
                    jsonb_build_array('Flag Alpha', 'Flag Bravo', 'Flag Charlie'), 'Ligue signaux'),
  'the dismissal is a reversible line of the Historique');
select is((select count(*)::int from admin_podium_flags((select season - 1 from s))
           where league_id = '13163000-0000-0000-0000-000000000001'), 0,
  'another season has no flag of these predictions');

select lives_ok($$select admin_undo_action((select id from line))$$, 'the admin undoes the dismissal');
select is((select count(*)::int from admin_podium_flags((select season from s))
           where league_id = '13163000-0000-0000-0000-000000000001'), 1,
  'the group is flagged again');
select is((select count(*)::int from admin_actions
           where action = 'dismiss_podium_flag' and undoes = (select id from line)), 1,
  'the undo is a line of the Historique');
select throws_ok($$select admin_undo_action((select id from line))$$, 'FT069', null,
  'a dismissal is undone once');

select * from finish();
rollback;
