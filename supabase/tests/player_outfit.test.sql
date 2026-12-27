-- pgTAP: the player's outfit (#2579, R36). Only the animals, patterns, colours and accessories of
-- the game, the hare for everyone, the rest once won and checked by the database; nobody dresses
-- another player.
begin;
select plan(51);

-- Rights ---------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'my_outfit_unlocks()', 'execute'),
  'a visitor cannot ask what is won');
select ok(not has_function_privilege('authenticated', 'private.outfit_unlocks(uuid)', 'execute'),
  'a player cannot ask what another player won');
select ok(not has_function_privilege('authenticated', 'private.dress_player()', 'execute'),
  'a player cannot call the trigger function');
select ok(not has_column_privilege('anon', 'profiles', 'animal', 'select')
  and not has_column_privilege('anon', 'profiles', 'singlet_pattern', 'select')
  and not has_column_privilege('anon', 'profiles', 'pattern_color', 'select')
  and not has_column_privilege('anon', 'profiles', 'accessory', 'select'),
  'a visitor reads no outfit from the table');

-- Players: Anna plays, Bob does not ---------------------------------------------------------------
insert into auth.users (id, email)
select ('2579a000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'outfit-' || n || '@example.test'
from generate_series(1, 200) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('2579a000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'Outfit ' || n, now()
from generate_series(1, 200) n;

-- A new player's outfit is drawn. 200 draws miss one of 4 patterns once in 10^24.
select is((select count(*) from profiles where pseudo like 'Outfit %'
           and (animal, accessory) = ('lievre', 'none')), 200::bigint,
  'a new player wears the hare, without accessory');
select is((select array_agg(distinct singlet_pattern order by singlet_pattern) from profiles
           where pseudo like 'Outfit %'), array['band', 'diag', 'plain', 'side'],
  'the pattern is drawn among the four');
select is((select count(distinct pattern_color) from profiles where pseudo like 'Outfit %'), 6::bigint,
  'the colour of the pattern is drawn among the six');
select is((select count(*) from profiles where pseudo like 'Outfit %' and pattern_color = bib_color),
  0::bigint, 'the two colours drawn are different');

update profiles set singlet_pattern = 'plain', bib_color = 'blue', pattern_color = 'blue'
where id in ('2579a000-0000-0000-0000-000000000001', '2579a000-0000-0000-0000-000000000002');

insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2579c000-0000-0000-0000-000000000001', 'outfit-old', 'Outfit old', '2034-06-01', '2034-06-02'),
  ('2579c000-0000-0000-0000-000000000002', 'outfit-new', 'Outfit new', '2036-06-01', '2036-06-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('2579e000-0000-0000-0000-000000000001', '2579c000-0000-0000-0000-000000000001', 'outfit-javelin',
   'Javelot', 'F', '2034-06-01 18:00+00', '2034-06-01 18:00+00'),
  ('2579e000-0000-0000-0000-000000000002', '2579c000-0000-0000-0000-000000000002', 'outfit-pole',
   'Saut à la perche', 'F', '2036-06-01 18:00+00', '2036-06-01 18:00+00'),
  ('2579e000-0000-0000-0000-000000000003', '2579c000-0000-0000-0000-000000000002', 'outfit-relay',
   'Relais 4x100 m', 'F', '2036-06-01 19:00+00', '2036-06-01 19:00+00');
-- Anna: one point in the throws two seasons ago, nothing but a zero in the vertical jumps, points
-- in a relay (no animal). Second of a league, first of a Manager league.
insert into score_events (user_id, competition_id, event_id, source, points, reason) values
  ('2579a000-0000-0000-0000-000000000001', '2579c000-0000-0000-0000-000000000001',
   '2579e000-0000-0000-0000-000000000001', 'prediction', 1, 'test'),
  ('2579a000-0000-0000-0000-000000000001', '2579c000-0000-0000-0000-000000000002',
   '2579e000-0000-0000-0000-000000000002', 'prediction', 0, 'test'),
  ('2579a000-0000-0000-0000-000000000001', '2579c000-0000-0000-0000-000000000002',
   '2579e000-0000-0000-0000-000000000003', 'prediction', 9, 'test');
insert into trophies (user_id, season, kind, metal, league_id, league_name, animal) values
  ('2579a000-0000-0000-0000-000000000001', 2034, 'league', 'silver', gen_random_uuid(), 'Ligue', 'ours'),
  ('2579a000-0000-0000-0000-000000000001', 2034, 'manager', 'gold', gen_random_uuid(), 'Manager', 'lievre');

-- Signed in as Anna ------------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

select lives_ok($$select animal, singlet_pattern, pattern_color, accessory from profiles$$,
  'a player reads the outfit of the others');
select throws_ok($$select blocked_at from profiles$$, '42501', null,
  'and still none of their private columns');

select results_eq($$select array(select unnest(animals) order by 1), laurel from my_outfit_unlocks()$$,
  $$values (array['lievre', 'ours'], false)$$,
  'the first point in a family wins its animal, for the next seasons too; no zero, no relay');
select lives_ok(
  $$update profiles set animal = 'ours' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'an animal won can be worn');
select throws_ok(
  $$update profiles set animal = 'chat' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'FT140', null, 'an animal of a family without any point is refused');
select throws_ok(
  $$update profiles set animal = 'renard' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'FT140', null, 'an animal of a family never played is refused');
select throws_ok(
  $$update profiles set animal = 'dragon' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'FT140', null, 'an unknown animal is refused');
select throws_ok(
  $$update profiles set animal = null where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23502', null, 'an outfit always has an animal');
select throws_ok(
  $$update profiles set accessory = 'laurel' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'FT140', null, 'the laurel is refused to a second place and to a Manager winner');
select lives_ok(
  $$update profiles set accessory = 'headband' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'the headband is for everyone');
select lives_ok(
  $$update profiles set accessory = 'glasses' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'the glasses are for everyone');
select throws_ok(
  $$update profiles set accessory = 'crown' where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23514', null, 'an unknown accessory is refused');

-- Singlet
select throws_ok(
  $$update profiles set singlet_pattern = 'dots' where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23514', null, 'an unknown pattern is refused');
select throws_ok(
  $$update profiles set pattern_color = 'pink' where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23514', null, 'an unknown colour of pattern is refused');
select throws_ok(
  $$update profiles set singlet_pattern = 'band' where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23514', null, 'a band in the colour of the singlet is refused');
select lives_ok(
  $$update profiles set singlet_pattern = 'diag', pattern_color = 'gold'
    where id = '2579a000-0000-0000-0000-000000000001'$$,
  'a sash in another colour is accepted');
select throws_ok(
  $$update profiles set pattern_color = 'blue' where id = '2579a000-0000-0000-0000-000000000001'$$,
  '23514', null, 'the sash cannot take the colour of the singlet');
-- The bib form changes the singlet's colour alone.
select lives_ok(
  $$update profiles set bib_color = 'gold' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'the singlet can take the colour of its sash');
select results_eq(
  $$select bib_color, pattern_color from profiles where id = '2579a000-0000-0000-0000-000000000001'$$,
  $$values ('gold', 'blue')$$, 'the two colours are then swapped');

-- Someone else's outfit
update profiles set accessory = 'headband' where id = '2579a000-0000-0000-0000-000000000002';
select is((select accessory from profiles where id = '2579a000-0000-0000-0000-000000000002'), 'none',
  'a player cannot change the outfit of another');
select throws_ok(
  $$insert into trophies (user_id, season, kind, metal, league_id, league_name)
    values ('2579a000-0000-0000-0000-000000000001', 2036, 'league', 'gold', gen_random_uuid(), 'Moi')$$,
  '42501', null, 'a player cannot give themselves the trophy behind the laurel');
select throws_ok(
  $$insert into score_events (user_id, competition_id, event_id, source, points, reason)
    values ('2579a000-0000-0000-0000-000000000001', '2579c000-0000-0000-0000-000000000002',
            '2579e000-0000-0000-0000-000000000002', 'manual', 5, 'test')$$,
  '42501', null, 'a player cannot give themselves the point behind an animal');

-- Signed in as Bob: nothing won ------------------------------------------------------------------
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select results_eq($$select animals, laurel from my_outfit_unlocks()$$,
  $$values (array['lievre'], false)$$, 'a player without a point has the hare alone');
select throws_ok(
  $$update profiles set animal = 'ours' where id = '2579a000-0000-0000-0000-000000000002'$$,
  'FT140', null, 'the animal won by another player is refused');

-- A profile created by a direct call, already dressed
reset role;
insert into auth.users (id, email) values
  ('2579a000-0000-0000-0000-000000000300', 'outfit-300@example.test');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000300","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at, animal)
    values ('2579a000-0000-0000-0000-000000000300', 'Outfit 300', now(), 'guepard')$$,
  'FT140', null, 'a new player cannot start with an animal to win');
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at, accessory)
    values ('2579a000-0000-0000-0000-000000000300', 'Outfit 300', now(), 'laurel')$$,
  'FT140', null, 'nor with the laurel');
select throws_ok(
  $$insert into profiles (id, pseudo, age_confirmed_at, bib_color, singlet_pattern, pattern_color)
    values ('2579a000-0000-0000-0000-000000000300', 'Outfit 300', now(), 'red', 'side', 'red')$$,
  '23514', null, 'nor with a pattern nobody can see');

-- The laurel, then what is lost -------------------------------------------------------------------
reset role;
insert into trophies (user_id, season, kind, metal, league_id, league_name, animal) values
  ('2579a000-0000-0000-0000-000000000001', 2036, 'league', 'gold', gen_random_uuid(), 'Ligue', 'ours');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select laurel from my_outfit_unlocks()), true, 'the winner of a league has the laurel');
select lives_ok(
  $$update profiles set accessory = 'laurel' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'and can wear it');

-- What Anna won stays hers: the trigger runs before row security, so a profile sent with her id must
-- get the same refusal whether she won the part (the laurel, the bear) or not (the cat).
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok(
  format($$insert into profiles (id, pseudo, age_confirmed_at, animal, accessory)
    values ('2579a000-0000-0000-0000-000000000001', 'Outfit spy', now(), %L, %L)$$, animal, accessory),
  '42501', 'only the player can wear this part of the outfit',
  format('a player inserting the id of another learns nothing (%s, %s)', animal, accessory))
from (values ('lievre', 'laurel'), ('ours', 'none'), ('chat', 'none')) t (animal, accessory);
select throws_ok(
  format($$update profiles set id = '2579a000-0000-0000-0000-000000000001', animal = %L, accessory = %L
    where id = '2579a000-0000-0000-0000-000000000002'$$, animal, accessory),
  '42501', 'only the player can wear this part of the outfit',
  format('a player taking the id of another learns nothing (%s, %s)', animal, accessory))
from (values ('lievre', 'laurel'), ('ours', 'none'), ('chat', 'none')) t (animal, accessory);
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  format($$insert into profiles (id, pseudo, age_confirmed_at, animal, accessory)
    values ('2579a000-0000-0000-0000-000000000001', 'Outfit spy', now(), %L, %L)$$, animal, accessory),
  '42501', null, format('a visitor learns nothing either (%s, %s)', animal, accessory))
from (values ('lievre', 'laurel'), ('ours', 'none'), ('chat', 'none')) t (animal, accessory);
select throws_ok(
  $$update profiles set id = '2579a000-0000-0000-0000-000000000001', accessory = 'laurel'
    where id = '2579a000-0000-0000-0000-000000000002'$$,
  '42501', null, 'nor by an update');

-- A result corrected takes the only point of the throws back.
reset role;
delete from score_events where event_id = '2579e000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2579a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok(
  $$update profiles set pseudo = 'Outfit Anna', animal = 'ours'
    where id = '2579a000-0000-0000-0000-000000000001'$$,
  'what is worn stays: the rest of the profile can still be saved');
select lives_ok(
  $$update profiles set animal = 'lievre' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'the hare can always be worn');
select throws_ok(
  $$update profiles set animal = 'ours' where id = '2579a000-0000-0000-0000-000000000001'$$,
  'FT140', null, 'an animal taken off and no longer won is refused');

-- Visitor
set local role anon;
select throws_ok($$select animal from profiles$$, '42501', null, 'a visitor reads no outfit');

select * from finish();
rollback;
