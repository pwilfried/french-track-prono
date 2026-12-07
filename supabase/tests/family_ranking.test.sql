-- pgTAP: the ranking by family of the band (#1342). A player appears in the ranking of a family
-- only when they agreed to; the others read ids and counts, never player_details. The local
-- database may hold other players (seed, demo): counts are compared before and after this test's
-- own rows. Rolled back at the end.
begin;
select plan(14);

select ok(not has_function_privilege('anon', 'family_ranking_members(text)', 'execute'),
  'a visitor cannot list the members of a family');
select ok(not has_function_privilege('anon', 'family_ranking_counts()', 'execute'),
  'a visitor cannot count the members of the families');
select ok(not has_function_privilege('authenticated', 'private.family_ranking_animals()', 'execute'),
  'a player cannot call private.family_ranking_animals');
select ok(not has_function_privilege('authenticated', 'band_animal(text)', 'execute'),
  'a player cannot call band_animal');

insert into auth.users (id, email) values
  ('f1342000-0000-0000-0000-000000000001', 'sprinter-yes@example.test'),
  ('f1342000-0000-0000-0000-000000000002', 'sprinter-no@example.test'),
  ('f1342000-0000-0000-0000-000000000003', 'jumper-yes@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f1342000-0000-0000-0000-000000000001', 'Fusée', now()),
  ('f1342000-0000-0000-0000-000000000002', 'Discrète', now()),
  ('f1342000-0000-0000-0000-000000000003', 'Ressort', now());

create temp table before_counts as select * from family_ranking_counts();
grant select on before_counts to authenticated;

insert into player_details (profile_id, sex, disciplines) values
  ('f1342000-0000-0000-0000-000000000002', 'F', '{100 m,Javelot}');
insert into player_details (profile_id, sex, disciplines, family_ranking) values
  ('f1342000-0000-0000-0000-000000000001', 'M', '{100 m,200 m,Relais 4x100 m}', true),
  ('f1342000-0000-0000-0000-000000000003', null, '{Triple saut,Saut à la perche}', true);

select is(
  (select family_ranking from player_details where profile_id = 'f1342000-0000-0000-0000-000000000002'),
  false, 'the agreement is off by default');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"f1342000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select ok('f1342000-0000-0000-0000-000000000001' in (select profile_id from family_ranking_members('guepard')),
  'a sprinter who agreed is in the cheetahs');
select ok('f1342000-0000-0000-0000-000000000002' not in (select profile_id from family_ranking_members('guepard')),
  'a sprinter who did not agree never appears');
select ok('f1342000-0000-0000-0000-000000000002' not in (select profile_id from family_ranking_members('ours')),
  'nor in any other family');
select ok('f1342000-0000-0000-0000-000000000003' in (select profile_id from family_ranking_members('kangourou'))
  and 'f1342000-0000-0000-0000-000000000003' in (select profile_id from family_ranking_members('chat')),
  'a player appears in each family they practise');
select ok('f1342000-0000-0000-0000-000000000001' not in (select profile_id from family_ranking_members('kangourou')),
  'and only in those');
select is(
  (select players from family_ranking_counts() where animal = 'guepard')
    - coalesce((select players from before_counts where animal = 'guepard'), 0),
  1, 'the cheetahs count the players who agreed, each once');
select is((select count(*)::int from player_details), 1,
  'the details of the others stay private');

-- The sprinter takes the agreement back: gone from the ranking at once.
select set_config('request.jwt.claims',
  '{"sub":"f1342000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
update player_details set family_ranking = false where profile_id = 'f1342000-0000-0000-0000-000000000001';
select ok('f1342000-0000-0000-0000-000000000001' not in (select profile_id from family_ranking_members('guepard')),
  'a player who takes the agreement back leaves the ranking');

-- Another player cannot switch it on for them.
select set_config('request.jwt.claims',
  '{"sub":"f1342000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
update player_details set family_ranking = true where profile_id = 'f1342000-0000-0000-0000-000000000002';
reset role;
select is(
  (select family_ranking from player_details where profile_id = 'f1342000-0000-0000-0000-000000000002'),
  false, 'nobody agrees for another player');

select * from finish();
rollback;
