-- pgTAP: the outfit sent with the rankings and the feeds (#2583). One shape, the generated column of
-- the profiles, given wherever the bib is; nobody writes it, a visitor reads it only on the lines of
-- the general ranking, and a blocked player stays out of them.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('2583a000-0000-0000-0000-000000000001', 'outfit-anna@example.test'),
  ('2583a000-0000-0000-0000-000000000002', 'outfit-bob@example.test');
insert into profiles (id, pseudo, age_confirmed_at, blocked_at, bib_number, bib_color, singlet_pattern,
                      pattern_color, accessory) values
  ('2583a000-0000-0000-0000-000000000001', 'Tenue Anna', now(), null, 42, 'blue', 'band', 'gold',
   'glasses'),
  ('2583a000-0000-0000-0000-000000000002', 'Tenue Bob', now(), now(), 7, 'red', 'plain', 'red', 'none');
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2583c000-0000-0000-0000-000000000001', 'outfit-reads', 'Outfit reads', '2036-06-01', '2036-06-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('2583e000-0000-0000-0000-000000000001', '2583c000-0000-0000-0000-000000000001', 'outfit-reads-100',
   '100 m', 'F', '2036-06-01 18:00+00', '2036-06-01 18:00+00');
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select ('2583a000-0000-0000-0000-00000000000' || n)::uuid, '2583c000-0000-0000-0000-000000000001',
       '2583e000-0000-0000-0000-000000000001', 'prediction', 10 * n, 'test'
from generate_series(1, 2) n;

-- One shape, the one of src/domain/outfit.ts ----------------------------------------------------
select is((select outfit from profiles where pseudo = 'Tenue Anna'),
  '{"animal": "lievre", "pattern": "band", "color": "blue", "patternColor": "gold", "number": 42,
    "accessory": "glasses"}'::jsonb,
  'the outfit holds the six parts under the names of the app');
update profiles set bib_number = 43 where pseudo = 'Tenue Anna';
select is((select outfit ->> 'number' from profiles where pseudo = 'Tenue Anna'), '43',
  'the outfit follows a change of one of its parts');

-- Every read that gives the bib of a player gives their outfit, as many times. Left out: the lists
-- of the back-office, which keep the bib, and the trigger that checks the outfit.
select is_empty(
  $$select p.proname from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prosrc ~ 'bib_color'
      and p.proname not in ('dress_player', 'admin_team', 'admin_list_players',
                            'admin_manager_league_members')
      and regexp_count(p.prosrc, '\.bib_color') <> regexp_count(p.prosrc, '\.outfit')$$,
  'every ranking and feed read gives the outfit with the bib');
select is_empty(
  $$select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and exists (select 1 from unnest(p.proargnames) a where a ~ 'bib_color$')
      and not exists (select 1 from unnest(p.proargnames) a where a ~ 'outfit$')
      and p.proname not in ('admin_team', 'admin_list_players', 'admin_manager_league_members')$$,
  'and names it in its answer');

-- Rights ------------------------------------------------------------------------------------------
select ok(not has_column_privilege('anon', 'profiles', 'outfit', 'select'),
  'a visitor reads no outfit from the table');
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and exists (select 1 from unnest(p.proargnames) a where a ~ 'outfit$')
     and has_function_privilege('anon', p.oid, 'execute')),
  array['ranking_page'], 'a visitor calls only the general ranking among these reads');
select ok(not has_function_privilege('anon', 'manager_feed(uuid)', 'execute')
  and not has_function_privilege('anon', 'national_team_of(text, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'admin_league_counting(uuid)', 'execute'),
  'nor the reads that answer in JSON');

-- As a visitor ------------------------------------------------------------------------------------
set local role anon;
select results_eq(
  $$select pseudo, outfit ->> 'pattern', outfit ->> 'patternColor'
    from ranking_page(array['outfit-reads'])$$,
  $$values ('Tenue Anna', 'band', 'gold')$$,
  'a visitor sees the outfit of a ranked player, and still not a blocked one');

-- As Anna -----------------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2583a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select pseudo, outfit ->> 'accessory'
    from evening_ranking(array['outfit-reads'], '2036-06-01', true)$$,
  $$values ('Tenue Anna', 'glasses')$$,
  'a player sees the outfits of the evening, not the one of a blocked player');
select lives_ok($$select pseudo, outfit from profiles$$, 'a player reads the outfits');
select throws_ok(
  $$update profiles set outfit = '{"animal": "ours"}'
    where id = '2583a000-0000-0000-0000-000000000001'$$,
  '428C9', null, 'a player cannot write an outfit past the checks of its parts');
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at, outfit)
    values ('2583a000-0000-0000-0000-000000000001', 'Tenue Anna', now(), '{}')$$,
  '428C9', null, 'nor sign up with one');

select * from finish();
rollback;
