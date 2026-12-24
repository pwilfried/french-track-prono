-- pgTAP: the admin excludes a cheater from the ranking of a season (#1316). The player leaves that
-- ranking only (their predictions and points stay), the frozen ranking is frozen again, the draw
-- reads the exclusion, the reason is never read by a player, and the undo of the Historique gives
-- back the state before.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(31);

insert into auth.users (id, email) values
  ('13160000-0000-0000-0000-000000000001', 'owner-exclusion@example.test'),
  ('13160000-0000-0000-0000-000000000002', 'cheat-exclusion@example.test'),
  ('13160000-0000-0000-0000-000000000003', 'twin-exclusion@example.test'),
  ('13160000-0000-0000-0000-000000000004', 'fair-exclusion@example.test'),
  ('13160000-0000-0000-0000-000000000005', 'admin-exclusion@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('13160000-0000-0000-0000-000000000001', 'Exclu Createur', now(), false),
  ('13160000-0000-0000-0000-000000000002', 'Exclu Tricheur', now(), false),
  ('13160000-0000-0000-0000-000000000003', 'Exclu Jumeau', now(), false),
  ('13160000-0000-0000-0000-000000000004', 'Exclu Loyal', now(), false),
  ('13160000-0000-0000-0000-000000000005', 'Exclu Arbitre', now(), true);

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;

-- Last June: season S - 1, over.
create temp table s (prev int);
insert into s select season_of(private.paris_today()) - 1;
grant select on s to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  ('1316c000-0000-0000-0000-000000000001', 'test-exclusion-june', 'Juin exclusion',
   make_date((select prev from s), 6, 15), make_date((select prev from s), 6, 15));
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('1316e000-0000-0000-0000-000000000001', '1316c000-0000-0000-0000-000000000001',
   'test-exclusion-100m', '100 m', 'M', make_date((select prev from s), 6, 15) + time '18:00',
   make_date((select prev from s), 6, 15) + time '18:00');
insert into leagues (id, name, owner_id) values
  ('13161000-0000-0000-0000-000000000001', 'Ligue exclusion', '13160000-0000-0000-0000-000000000001');
insert into league_memberships (league_id, user_id, role, joined_at)
select '13161000-0000-0000-0000-000000000001', u,
       case when u = '13160000-0000-0000-0000-000000000001'::uuid then 'owner' else 'member' end::league_role,
       '2000-01-01'
from unnest(array['13160000-0000-0000-0000-000000000001', '13160000-0000-0000-0000-000000000002',
                  '13160000-0000-0000-0000-000000000003', '13160000-0000-0000-0000-000000000004']::uuid[]) u;
insert into league_competitions (league_id, competition_id) values
  ('13161000-0000-0000-0000-000000000001', '1316c000-0000-0000-0000-000000000001');
-- The cheater 20, their twin 15, the fair player 5.
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select v.u, '1316c000-0000-0000-0000-000000000001', '1316e000-0000-0000-0000-000000000001',
       'prediction', v.p, 'test'
from (values ('13160000-0000-0000-0000-000000000002'::uuid, 20),
             ('13160000-0000-0000-0000-000000000003'::uuid, 15),
             ('13160000-0000-0000-0000-000000000004'::uuid, 5)) v(u, p);
insert into league_predictions (league_id, user_id, event_id)
select '13161000-0000-0000-0000-000000000001', user_id, event_id from score_events
where reason = 'test' and competition_id = '1316c000-0000-0000-0000-000000000001';
-- The season before, the cheater 7, on a competition out of the league.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('1316c000-0000-0000-0000-000000000002', 'test-exclusion-older', 'Juin exclusion avant',
   make_date((select prev from s) - 1, 6, 15), make_date((select prev from s) - 1, 6, 15));
insert into score_events (user_id, competition_id, source, points, reason)
values ('13160000-0000-0000-0000-000000000002', '1316c000-0000-0000-0000-000000000002',
        'prediction', 7, 'test-older');
-- The season over is frozen with the cheater first.
select private.freeze_league_season('13161000-0000-0000-0000-000000000001', (select prev from s));

-- 1. Rights ---------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'admin_exclude_from_ranking(uuid[], uuid, int, text)', 'execute'),
  'a visitor cannot exclude');
select ok(not has_function_privilege('anon', 'league_ranking_exclusions(uuid)', 'execute'),
  'a visitor cannot read the exclusions of a league');
select ok(
  not has_function_privilege('authenticated', 'private.undo_ranking_exclusion(admin_actions)', 'execute')
  and not has_function_privilege('authenticated', 'private.refreeze_league_season(uuid, int)', 'execute'),
  'the private helpers are for the database only');
select ok(
  (select bool_and(prosecdef and 'search_path=public' = any(proconfig)) from pg_proc
   where oid in ('public.admin_exclude_from_ranking(uuid[], uuid, int, text)'::regprocedure,
                 'public.league_ranking_exclusions(uuid)'::regprocedure,
                 'private.undo_ranking_exclusion(admin_actions)'::regprocedure)),
  'the exclusion functions are security definer with a fixed search_path');

set local role authenticated;
select act_as('13160000-0000-0000-0000-000000000001');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[],
    '13161000-0000-0000-0000-000000000001', (select prev from s), 'multi_account')$$,
  '42501', null, 'the creator of the league is not an admin: no exclusion');

-- 2. Bounded input --------------------------------------------------------------------------------
select act_as('13160000-0000-0000-0000-000000000005');
select throws_ok(
  $$select admin_exclude_from_ranking(array[]::uuid[], null, (select prev from s), 'other')$$,
  '22023', null, 'no player: refused');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[], null,
    (select prev from s), 'he cheats, everybody knows')$$,
  '22023', null, 'a reason outside the ready ones: refused');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[], null,
    1900, 'other')$$,
  '22023', null, 'a season out of bounds: refused');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000005']::uuid[],
    '13161000-0000-0000-0000-000000000001', (select prev from s), 'other')$$,
  'P0002', null, 'a player who never was in the league: refused');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[],
    '13161000-0000-0000-0000-0000000000ff', (select prev from s), 'other')$$,
  'P0002', null, 'an unknown league: refused');

-- 3. A grouped exclusion from the league ----------------------------------------------------------
create temp table line (id uuid);
grant select, insert on line to authenticated;
insert into line select admin_exclude_from_ranking(
  array['13160000-0000-0000-0000-000000000002', '13160000-0000-0000-0000-000000000003']::uuid[],
  '13161000-0000-0000-0000-000000000001', (select prev from s), 'multi_account');
select is((select count(*)::int from ranking_exclusions), 2,
  'the cheater and the linked account are excluded at once');
select results_eq(
  $$select action, reason, reversible, payload -> 'pseudos' from admin_actions where id = (select id from line)$$,
  $$values ('exclude_from_ranking'::text, 'multi_account'::text, true,
            '["Exclu Jumeau", "Exclu Tricheur"]'::jsonb)$$,
  'one reversible line of the Historique, with the reason and the pseudos');
select throws_ok(
  $$select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[],
    '13161000-0000-0000-0000-000000000001', (select prev from s), 'other')$$,
  'FT101', null, 'excluding the same player twice from the same ranking: refused');

-- The ranking computed and the frozen ranking leave them out; their points stay.
select act_as('13160000-0000-0000-0000-000000000004');
select results_eq(
  $$select user_id::text, points, rank from league_season_ranking('13161000-0000-0000-0000-000000000001', (select prev from s))$$,
  $$values ('13160000-0000-0000-0000-000000000004', 5::bigint, 1),
           ('13160000-0000-0000-0000-000000000001', 0::bigint, 2)$$,
  'the frozen ranking of the season is frozen again without the excluded players');
reset role;
select results_eq(
  $$select user_id::text, points from private.league_season_points('13161000-0000-0000-0000-000000000001', (select prev from s)) order by points desc$$,
  $$values ('13160000-0000-0000-0000-000000000004', 5::bigint),
           ('13160000-0000-0000-0000-000000000001', 0::bigint)$$,
  'the ranking computed now leaves them out too');
select is((select count(*)::int from score_events where reason = 'test'), 3,
  'their predictions and points stay');
select is((select count(*)::int from league_predictions
           where league_id = '13161000-0000-0000-0000-000000000001'), 3,
  'their predictions stay in the league');

-- Members read who is out, never why.
set local role authenticated;
select act_as('13160000-0000-0000-0000-000000000004');
select results_eq(
  $$select user_id::text, competition_slug from league_ranking_exclusions('13161000-0000-0000-0000-000000000001')$$,
  $$values ('13160000-0000-0000-0000-000000000002', 'test-exclusion-june'),
           ('13160000-0000-0000-0000-000000000003', 'test-exclusion-june')$$,
  'a member reads the competitions each excluded player is out of');
select is((select count(*)::int from ranking_exclusions), 0,
  'a player reads no exclusion, so no reason');
select act_as('13160000-0000-0000-0000-000000000005');
select lives_ok(
  $$select * from league_ranking_exclusions('13161000-0000-0000-0000-000000000001')$$,
  'the admin reads them too');
select act_as('13160000-0000-0000-0000-0000000000ff');
select throws_ok(
  $$select * from league_ranking_exclusions('13161000-0000-0000-0000-000000000001')$$,
  '42501', null, 'a player outside the league does not read its exclusions');

-- The draw reads the exclusions of the season.
select act_as('13160000-0000-0000-0000-000000000005');
select is(
  (select jsonb_array_length(admin_trophy_facts((select prev from s)) -> 'exclusions')), 2,
  'the facts of the draw give the exclusions of the season');
select is(
  admin_trophy_facts((select prev from s)) -> 'exclusions' -> 0 ->> 'league_id',
  '13161000-0000-0000-0000-000000000001',
  'each with its league');

-- 4. Undo from the Historique: back to the state before -------------------------------------------
select lives_ok($$select admin_undo_action((select id from line))$$, 'the admin undoes the exclusion');
select is((select count(*)::int from ranking_exclusions), 0, 'nobody is excluded any more');
reset role;
select results_eq(
  $$select (x ->> 'user_id'), (x ->> 'points')::int, (x ->> 'rank')::int
    from league_season_rankings r, jsonb_array_elements(r.standings) x
    where r.league_id = '13161000-0000-0000-0000-000000000001'$$,
  $$values ('13160000-0000-0000-0000-000000000002', 20, 1),
           ('13160000-0000-0000-0000-000000000003', 15, 2),
           ('13160000-0000-0000-0000-000000000004', 5, 3),
           ('13160000-0000-0000-0000-000000000001', 0, 4)$$,
  'the frozen ranking is the one of before');
select is((select count(*)::int from admin_actions
           where action = 'exclude_from_ranking' and undoes = (select id from line)), 1,
  'the undo is a line of the Historique');
set local role authenticated;
select act_as('13160000-0000-0000-0000-000000000005');
select throws_ok($$select admin_undo_action((select id from line))$$, 'FT069', null,
  'an exclusion is undone once');

-- 5. The general ranking of a season --------------------------------------------------------------
select admin_exclude_from_ranking(array['13160000-0000-0000-0000-000000000002']::uuid[], null,
  (select prev from s), 'copied_predictions');
select act_as('13160000-0000-0000-0000-000000000004');
select results_eq(
  $$select pseudo, points from ranking_page(array['test-exclusion-june']) order by line_no$$,
  $$values ('Exclu Jumeau'::text, 15), ('Exclu Loyal'::text, 5)$$,
  'a player excluded from the general ranking of the season is out of it');
select results_eq(
  $$select user_id::text, points from league_season_ranking('13161000-0000-0000-0000-000000000001', (select prev from s)) where rank = 1$$,
  $$values ('13160000-0000-0000-0000-000000000002', 20::bigint)$$,
  'an exclusion from the general ranking leaves the league rankings as they are');
-- Competitions over two seasons: only the season of the exclusion is taken out.
select results_eq(
  $$select pseudo, points from ranking_page(array['test-exclusion-june', 'test-exclusion-older'])
    order by line_no$$,
  $$values ('Exclu Jumeau'::text, 15), ('Exclu Tricheur'::text, 7), ('Exclu Loyal'::text, 5)$$,
  'over two seasons, the excluded player keeps the points of the other season only');

select * from finish();
rollback;
