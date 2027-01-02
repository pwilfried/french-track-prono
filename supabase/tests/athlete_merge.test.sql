-- pgTAP: the back-office pastes athletes, merges a duplicate into the right athlete and deletes an
-- athlete never used (#1214). Rolled back at the end.
begin;
select plan(35);

insert into auth.users (id, email) values
  ('d1d1d1d1-0000-0000-0000-000000000001', 'merge-admin@example.test'),
  ('d1d1d1d1-0000-0000-0000-000000000002', 'merge-player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('d1d1d1d1-0000-0000-0000-000000000001', 'Admin Doublons', now(), true),
  ('d1d1d1d1-0000-0000-0000-000000000002', 'Joueur Doublons', now(), false);

-- K is kept, D is its duplicate, O1 and O2 complete a podium, C meets K (same event, same team),
-- U is never used.
insert into athletes (id, slug, name, country_code, gender, wikidata_id, wikidata_status) values
  ('d1d1d1d1-aaaa-0000-0000-00000000000b', 'merge-keep-pgtap', 'Zoé Gardée', 'FRA', 'F', null, 'unknown'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000d', 'merge-dup-pgtap', 'Zoe Gardee', 'FRA', 'F', 'Q999999991', 'linked'),
  ('d1d1d1d1-aaaa-0000-0000-000000000001', 'merge-o1-pgtap', 'Une Fictive', 'BEL', 'F', null, 'unknown'),
  ('d1d1d1d1-aaaa-0000-0000-000000000002', 'merge-o2-pgtap', 'Deux Fictive', 'ESP', 'F', null, 'unknown'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000c', 'merge-c-pgtap', 'Zoé Croisée', 'FRA', 'F', null, 'unknown'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000e', 'merge-unused-pgtap', 'Zoé Inutile', 'FRA', 'F', null, 'unknown');
insert into athlete_disciplines (athlete_id, discipline, is_primary) values
  ('d1d1d1d1-aaaa-0000-0000-00000000000b', '200 m', true),
  ('d1d1d1d1-aaaa-0000-0000-00000000000d', '100 m', true);

update athletes set birth_date = '2001-02-03', manager_price = 7
 where id = 'd1d1d1d1-aaaa-0000-0000-00000000000d';

-- The spellings kept for D: a new one, one K has too, and the very name of K (#3344).
insert into athlete_name_variants (athlete_id, name) values
  ('d1d1d1d1-aaaa-0000-0000-00000000000b', 'Zo Gardée'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000d', 'Zo Gardée'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000d', 'Zozo Gardée'),
  ('d1d1d1d1-aaaa-0000-0000-00000000000d', 'Zoé Gardée');

insert into competitions (id, slug, name, starts_on, ends_on) values
  ('d1d1d1d1-cccc-0000-0000-000000000001', 'merge-pgtap', 'Meeting Doublons', current_date - 1, current_date + 1);
-- E1 is locked and has its result; E2 is still open.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-cccc-0000-0000-000000000001', 'merge-100m', '100 m', 'F',
   now() - interval '1 hour', now() - interval '2 hours'),
  ('d1d1d1d1-eeee-0000-0000-000000000002', 'd1d1d1d1-cccc-0000-0000-000000000001', 'merge-200m', '200 m', 'F',
   now() + interval '1 day', now() + interval '1 day');
insert into entries (event_id, athlete_id) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000d'),
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-000000000001'),
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-000000000002'),
  ('d1d1d1d1-eeee-0000-0000-000000000002', 'd1d1d1d1-aaaa-0000-0000-00000000000b'),
  ('d1d1d1d1-eeee-0000-0000-000000000002', 'd1d1d1d1-aaaa-0000-0000-00000000000c');
insert into results (event_id, athlete_id, rank, mark) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000d', 1, '11.10');
insert into event_performances (event_id, athlete_id, status, place, mark) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000d', 'ok', 1, '11.10');
insert into event_odds (event_id, athlete_id, odds) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000d', 2.5);
-- A podium given before the lock (the lock trigger is set aside to write it now).
alter table predictions disable trigger trg_prediction_lock;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3) values
  ('d1d1d1d1-0000-0000-0000-000000000002', 'd1d1d1d1-eeee-0000-0000-000000000001',
   'd1d1d1d1-cccc-0000-0000-000000000001',
   'd1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-000000000001',
   'd1d1d1d1-aaaa-0000-0000-000000000002');
alter table predictions enable trigger trg_prediction_lock;
insert into frenchtrack_picks (event_id, p1, p2, p3) values
  ('d1d1d1d1-eeee-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-000000000002',
   'd1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-000000000001');

-- French Track Manager: D and C are signed in the league where K is too; the player bids on D.
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('d1d1d1d1-ffff-0000-0000-000000000001', 'Ligue Doublons', 'd1d1d1d1-0000-0000-0000-000000000002',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
   now() - interval '1 day'),
  ('d1d1d1d1-ffff-0000-0000-000000000002', 'Ligue Enchères', 'd1d1d1d1-0000-0000-0000-000000000002',
   '{"budget": 100, "rounds": {"firstHours": 48, "longRounds": 2, "nextHours": 24}}',
   now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  ('d1d1d1d1-ffff-0000-0000-000000000001', 'd1d1d1d1-0000-0000-0000-000000000002'),
  ('d1d1d1d1-ffff-0000-0000-000000000002', 'd1d1d1d1-0000-0000-0000-000000000002');
insert into manager_rounds (league_id, round, ends_at) values
  ('d1d1d1d1-ffff-0000-0000-000000000001', 1, now());
insert into manager_awards (league_id, athlete_id, user_id, amount, round) values
  ('d1d1d1d1-ffff-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000b', 'd1d1d1d1-0000-0000-0000-000000000002', 10, 1),
  ('d1d1d1d1-ffff-0000-0000-000000000001', 'd1d1d1d1-aaaa-0000-0000-00000000000c', 'd1d1d1d1-0000-0000-0000-000000000002', 10, 1);
insert into manager_bids (league_id, user_id, athlete_id, amount) values
  ('d1d1d1d1-ffff-0000-0000-000000000002', 'd1d1d1d1-0000-0000-0000-000000000002', 'd1d1d1d1-aaaa-0000-0000-00000000000d', 12);

-- A player can do none of it.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_merge_athlete('d1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  '42501', null, 'a player cannot merge athletes');
select throws_ok($$select admin_athlete_merge_conflicts('d1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  '42501', null, 'a player cannot read the conflicts of a merge');
select throws_ok($$select admin_delete_athlete('d1d1d1d1-aaaa-0000-0000-00000000000e')$$,
  '42501', null, 'a player cannot delete an athlete');
select throws_ok($$select admin_athlete_uses('d1d1d1d1-aaaa-0000-0000-00000000000e')$$,
  '42501', null, 'a player cannot read what an athlete is used in');
select throws_ok($$select admin_import_athletes('[]')$$,
  '42501', null, 'a player cannot import athletes');

select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- Merge: refusals.
select throws_ok($$select admin_merge_athlete('d1d1d1d1-aaaa-0000-0000-00000000000b', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  '22023', null, 'an athlete cannot be merged into themselves');
select throws_ok($$select admin_merge_athlete('d1d1d1d1-aaaa-0000-0000-0000000000ff', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  'P0002', null, 'an unknown athlete is refused');
select results_eq(
  $$select kind, competition, discipline, gender, league
    from admin_athlete_merge_conflicts('d1d1d1d1-aaaa-0000-0000-00000000000c', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  $$values ('event', 'Meeting Doublons', '200 m', 'F', null::text),
           ('manager', null, null, null, 'Ligue Doublons')$$,
  'the conflicts say where the two athletes meet: an event, a Manager team');
select throws_ok($$select admin_merge_athlete('d1d1d1d1-aaaa-0000-0000-00000000000c', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  '23503', null, 'two athletes in the same event or team are not merged');
select is((select count(*)::int from athletes where id = 'd1d1d1d1-aaaa-0000-0000-00000000000c'), 1,
  'a refused merge changes nothing');

-- Merge: D into K.
select is_empty($$select * from admin_athlete_merge_conflicts('d1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  'D and K never meet');
select is(admin_merge_athlete('d1d1d1d1-aaaa-0000-0000-00000000000d', 'd1d1d1d1-aaaa-0000-0000-00000000000b'),
  'merge-keep-pgtap', 'the admin merges D into K: the slug of K comes back');
reset role;

select is((select count(*)::int from athletes where id = 'd1d1d1d1-aaaa-0000-0000-00000000000d'), 0,
  'the duplicate is gone');
select results_eq(
  $$select athlete_id from entries where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001' order by athlete_id$$,
  $$values ('d1d1d1d1-aaaa-0000-0000-000000000001'::uuid), ('d1d1d1d1-aaaa-0000-0000-000000000002'::uuid),
           ('d1d1d1d1-aaaa-0000-0000-00000000000b'::uuid)$$,
  'K is on the start list of D');
select is((select athlete_id from results where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the result of D is K''s');
select is((select athlete_id from event_performances where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the performance of D is K''s');
select is((select athlete_id from event_odds where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the odds of D are K''s');
select is((select p1 from predictions where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the locked podium of the player names K');
select is((select p2 from frenchtrack_picks where event_id = 'd1d1d1d1-eeee-0000-0000-000000000001'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the FrenchTrack podium names K');
select is((select athlete_id from manager_bids where league_id = 'd1d1d1d1-ffff-0000-0000-000000000002'),
  'd1d1d1d1-aaaa-0000-0000-00000000000b'::uuid, 'the Manager bid on D is on K');
select results_eq(
  $$select discipline, is_primary from athlete_disciplines
    where athlete_id = 'd1d1d1d1-aaaa-0000-0000-00000000000b' order by discipline$$,
  $$values ('100 m', false), ('200 m', true)$$,
  'K gets the discipline of D and keeps their main one');
select ok(exists (select 1 from athlete_records where athlete_id = 'd1d1d1d1-aaaa-0000-0000-00000000000b'
                  and discipline = '100 m' and kind = 'pr' and mark = '11.10'),
  'the records of D are K''s');
select results_eq(
  $$select name from athlete_name_variants
    where athlete_id = 'd1d1d1d1-aaaa-0000-0000-00000000000b' order by name$$,
  $$values ('Zo Gardée'), ('Zozo Gardée')$$,
  'the spellings of D are K''s, each once, without the name of K');
select results_eq(
  $$select wikidata_id, wikidata_status from athletes where id = 'd1d1d1d1-aaaa-0000-0000-00000000000b'$$,
  $$values ('Q999999991', 'linked')$$, 'K takes the Wikidata link of D');
select is((select count(*)::int from pg_trigger
           where tgname in ('trg_prediction_lock', 'trg_manager_lineup_lock', 'trg_manager_lineup_entry_lock')
             and tgenabled = 'O'), 3, 'the lock triggers are on again');
select is((select payload ->> 'into_name' from admin_actions
           where action = 'edit_athlete' and payload ->> 'action' = 'merge'
             and payload ->> 'athlete' = 'd1d1d1d1-aaaa-0000-0000-00000000000d'),
  'Zoé Gardée', 'the merge is logged');
-- What the admin needs to create the lost file again (#3032): taken before the merge moves it.
select is((select payload -> 'lost' || jsonb_build_object('into_country', payload -> 'into_country')
           from admin_actions
           where action = 'edit_athlete' and payload ->> 'action' = 'merge'
             and payload ->> 'athlete' = 'd1d1d1d1-aaaa-0000-0000-00000000000d'),
  '{"country": "FRA", "gender": "F", "birth_date": "2001-02-03", "manager_price": 7,
    "wikidata_id": "Q999999991", "world_athletics_id": null, "disciplines": ["100 m"],
    "records": [{"discipline": "100 m", "kind": "pr", "surface": "outdoor", "mark": "11.10"},
                {"discipline": "100 m", "kind": "sb", "surface": "outdoor", "mark": "11.10"}],
    "into_country": "FRA"}'::jsonb,
  'the log keeps the file that disappeared');

-- Delete.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d1d1d1d1-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is(admin_athlete_uses('d1d1d1d1-aaaa-0000-0000-00000000000b'),
  array['entries', 'performances', 'predictions', 'manager'], 'K is used everywhere');
select throws_ok($$select admin_delete_athlete('d1d1d1d1-aaaa-0000-0000-00000000000b')$$,
  '23503', null, 'an athlete used is not deleted');
select is(admin_athlete_uses('d1d1d1d1-aaaa-0000-0000-00000000000e'), '{}'::text[],
  'U is used nowhere');
select lives_ok($$select admin_delete_athlete('d1d1d1d1-aaaa-0000-0000-00000000000e')$$,
  'the admin deletes an athlete never used');

-- Import.
select is(admin_import_athletes($$[
  {"name": "Importée Pgtap", "country": "FRA", "gender": "F", "slug": "merge-keep-pgtap",
   "disciplines": [{"discipline": "100 m", "primary": true}],
   "records": [{"discipline": "100 m", "kind": "pr", "mark": "11.20", "value": 11.2}]}
]$$::jsonb), 1, 'the admin imports one athlete');
select throws_ok($$select admin_import_athletes('[{"name": "", "country": "FRA", "gender": "F", "slug": "x"}]')$$,
  '22023', null, 'a line without a name is refused');
reset role;

select is((select count(*)::int from athletes where id = 'd1d1d1d1-aaaa-0000-0000-00000000000e'), 0,
  'the unused athlete is gone');
select results_eq(
  $$select a.slug, d.is_primary, r.mark, r.verified from athletes a
    join athlete_disciplines d on d.athlete_id = a.id
    join athlete_records r on r.athlete_id = a.id
    where a.name = 'Importée Pgtap'$$,
  $$values ('merge-keep-pgtap-2', true, '11.20', false)$$,
  'the athlete imported has a free slug, a main discipline and an unverified PB');

select * from finish();
rollback;
