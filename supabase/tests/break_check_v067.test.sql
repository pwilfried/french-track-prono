-- pgTAP: the attacks of the v0.67 break check (#1921) that the database pushes back, beyond those
-- already replayed in admin_import_program, admin_manager_mercatos, podium_flags,
-- ranking_exclusions and rewards_admin. An admin without the second factor reads no mercato, no
-- podium flag and excludes nobody; a player reads no dismissal; a locked final is left as it was
-- by a new version of the program; two exclusions that overlap are undone one by one, each back to
-- the state it found, the frozen ranking included.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(18);

insert into auth.users (id, email) values
  ('e1921000-0000-0000-0000-000000000001', 'owner1921@example.test'),
  ('e1921000-0000-0000-0000-000000000002', 'cheat1921@example.test'),
  ('e1921000-0000-0000-0000-000000000003', 'twin1921@example.test'),
  ('e1921000-0000-0000-0000-000000000004', 'fair1921@example.test'),
  ('e1921000-0000-0000-0000-000000000005', 'admin1921@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('e1921000-0000-0000-0000-000000000001', 'Casse Createur', now(), false),
  ('e1921000-0000-0000-0000-000000000002', 'Casse Tricheur', now(), false),
  ('e1921000-0000-0000-0000-000000000003', 'Casse Jumeau', now(), false),
  ('e1921000-0000-0000-0000-000000000004', 'Casse Loyal', now(), false),
  ('e1921000-0000-0000-0000-000000000005', 'Casse Arbitre', now(), true);

create function pg_temp.act_as(p_user text, p_aal text default 'aal2') returns void
language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true)
$$;
grant execute on function pg_temp.act_as(text, text) to authenticated;

-- Last June: season S - 1, over, its league ranking frozen.
create temp table s (prev int);
insert into s select season_of(private.paris_today()) - 1;
grant select on s to authenticated;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('e1921000-0000-0000-0000-0000000000c1', 'casse-juin', 'Meeting casse',
   make_date((select prev from s), 6, 15), make_date((select prev from s), 6, 15));
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('e1921000-0000-0000-0000-0000000000e1', 'e1921000-0000-0000-0000-0000000000c1',
   'casse-juin-100m', '100 m', 'M', make_date((select prev from s), 6, 15) + time '18:00',
   make_date((select prev from s), 6, 15) + time '18:00');
insert into leagues (id, name, owner_id) values
  ('e1921000-0000-0000-0000-0000000000f1', 'Ligue casse', 'e1921000-0000-0000-0000-000000000001');
insert into league_memberships (league_id, user_id, role, joined_at)
select 'e1921000-0000-0000-0000-0000000000f1', u,
       case when u = 'e1921000-0000-0000-0000-000000000001'::uuid then 'owner' else 'member' end::league_role,
       '2000-01-01'
from unnest(array['e1921000-0000-0000-0000-000000000001', 'e1921000-0000-0000-0000-000000000002',
                  'e1921000-0000-0000-0000-000000000003', 'e1921000-0000-0000-0000-000000000004']::uuid[]) u;
insert into league_competitions (league_id, competition_id) values
  ('e1921000-0000-0000-0000-0000000000f1', 'e1921000-0000-0000-0000-0000000000c1');
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select u, 'e1921000-0000-0000-0000-0000000000c1', 'e1921000-0000-0000-0000-0000000000e1',
       'prediction', p, 'test'
from (values ('e1921000-0000-0000-0000-000000000002'::uuid, 20),
             ('e1921000-0000-0000-0000-000000000003'::uuid, 15),
             ('e1921000-0000-0000-0000-000000000004'::uuid, 5)) v(u, p);
insert into league_predictions (league_id, user_id, event_id)
select 'e1921000-0000-0000-0000-0000000000f1', u, 'e1921000-0000-0000-0000-0000000000e1'
from unnest(array['e1921000-0000-0000-0000-000000000002', 'e1921000-0000-0000-0000-000000000003',
                  'e1921000-0000-0000-0000-000000000004']::uuid[]) u;
select private.freeze_league_season('e1921000-0000-0000-0000-0000000000f1', (select prev from s));

create temp view frozen as
  select x ->> 'user_id' as user_id, (x ->> 'rank')::int as rank
  from league_season_rankings r, jsonb_array_elements(r.standings) x
  where r.league_id = 'e1921000-0000-0000-0000-0000000000f1';
create temp table before_any as select * from frozen;

-- A final ahead, locked already (its lock passed, it starts later), with one athlete entered.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft) values
  ('e1921000-0000-0000-0000-0000000000c2', 'casse-programme', 'Programme casse', current_date,
   current_date + 1, true);
insert into athletes (id, slug, name, country_code, gender) values
  ('e1921000-0000-0000-0000-0000000000a1', 'casse-un', 'Casse Un', 'FRA', 'M'),
  ('e1921000-0000-0000-0000-0000000000a2', 'casse-deux', 'Casse Deux', 'BEL', 'M');
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('e1921000-0000-0000-0000-0000000000e2', 'e1921000-0000-0000-0000-0000000000c2',
   'casse-programme-800m', '800 m', 'M', 'final', now() + interval '1 hour',
   now() - interval '1 minute');
insert into entries (event_id, athlete_id) values
  ('e1921000-0000-0000-0000-0000000000e2', 'e1921000-0000-0000-0000-0000000000a1');

-- 1. An admin without the second factor --------------------------------------------------------
set local role authenticated;
select pg_temp.act_as('e1921000-0000-0000-0000-000000000005', 'aal1');
select throws_ok(
  $$select * from admin_manager_mercato_members('e1921000-0000-0000-0000-0000000000f1')$$,
  '42501', null, 'an admin without the second factor reads no mercato');
select throws_ok($$select * from admin_podium_flags((select prev from s))$$, '42501', null,
  'an admin without the second factor reads no podium flag');
select throws_ok(
  $$select admin_exclude_from_ranking(array['e1921000-0000-0000-0000-000000000002']::uuid[],
    'e1921000-0000-0000-0000-0000000000f1', (select prev from s), 'multi_account')$$,
  '42501', null, 'an admin without the second factor excludes nobody');
select throws_ok(
  $$select admin_import_program('casse-programme', '[]'::jsonb, '[]'::jsonb)$$,
  '42501', null, 'an admin without the second factor imports no program');

-- 2. A player -----------------------------------------------------------------------------------
select pg_temp.act_as('e1921000-0000-0000-0000-000000000002');
select throws_ok(
  $$select admin_dismiss_podium_flag('e1921000-0000-0000-0000-0000000000f1', (select prev from s),
    array['e1921000-0000-0000-0000-000000000002', 'e1921000-0000-0000-0000-000000000003']::uuid[])$$,
  '42501', null, 'a cheater cannot clear their own podium flag');
select is((select count(*)::int from podium_flag_dismissals), 0,
  'a player reads no dismissal');
select throws_ok($$insert into ranking_exclusions (user_id, season, reason)
  values ('e1921000-0000-0000-0000-000000000004', 2030, 'other')$$, '42501', null,
  'a player cannot write an exclusion directly');

-- 3. A new version of the program leaves a locked final as it was --------------------------------
select pg_temp.act_as('e1921000-0000-0000-0000-000000000005');
select lives_ok(
  $$select admin_import_program('casse-programme', jsonb_build_array(jsonb_build_object(
      'slug', 'casse-programme-800m', 'discipline', '800 m', 'gender', 'M',
      'starts_at', now() + interval '3 hours', 'lock_at', now() + interval '2 hours', 'move', true,
      'remove', jsonb_build_array('e1921000-0000-0000-0000-0000000000a1'),
      'entries', jsonb_build_array(jsonb_build_object('athlete_id', 'e1921000-0000-0000-0000-0000000000a2')))),
    '[]'::jsonb)$$,
  'the import goes through');
reset role;
select ok((select lock_at <= now() from events where id = 'e1921000-0000-0000-0000-0000000000e2'),
  'the locked final is not reopened');
select results_eq(
  $$select athlete_id from entries where event_id = 'e1921000-0000-0000-0000-0000000000e2'$$,
  $$values ('e1921000-0000-0000-0000-0000000000a1'::uuid)$$,
  'its start list is unchanged: nobody added, nobody removed');

-- 4. Two exclusions that overlap, undone one by one ----------------------------------------------
select is((select count(*)::int from before_any), 4, 'the league ranking of the season is frozen');
set local role authenticated;
select pg_temp.act_as('e1921000-0000-0000-0000-000000000005');
create temp table lines (n int, id uuid);
grant select, insert on lines to authenticated;
insert into lines select 1, admin_exclude_from_ranking(
  array['e1921000-0000-0000-0000-000000000002']::uuid[], 'e1921000-0000-0000-0000-0000000000f1',
  (select prev from s), 'multi_account');
reset role;
create temp table after_first as select * from frozen;
set local role authenticated;
-- The second line names the cheater again with the twin: only the twin is added.
insert into lines select 2, admin_exclude_from_ranking(
  array['e1921000-0000-0000-0000-000000000002', 'e1921000-0000-0000-0000-000000000003']::uuid[],
  'e1921000-0000-0000-0000-0000000000f1', (select prev from s), 'multi_account');
reset role;
select is((select payload -> 'users' from admin_actions where id = (select id from lines where n = 2)),
  '["e1921000-0000-0000-0000-000000000003"]'::jsonb,
  'the second line names only the account it added');

set local role authenticated;
select lives_ok($$select admin_undo_action((select id from lines where n = 2))$$,
  'the second exclusion is undone');
reset role;
select results_eq($$select user_id::text from ranking_exclusions
                    where league_id = 'e1921000-0000-0000-0000-0000000000f1'$$,
  $$values ('e1921000-0000-0000-0000-000000000002')$$,
  'the cheater of the first line stays excluded');
select set_eq($$select * from frozen$$, $$select * from after_first$$,
  'the frozen ranking is back to the state after the first exclusion');

set local role authenticated;
select lives_ok($$select admin_undo_action((select id from lines where n = 1))$$,
  'the first exclusion is undone');
reset role;
select is((select count(*)::int from ranking_exclusions
           where league_id = 'e1921000-0000-0000-0000-0000000000f1'), 0, 'nobody is excluded');
select set_eq($$select * from frozen$$, $$select * from before_any$$,
  'the frozen ranking is the one of before both exclusions');

select * from finish();
rollback;
