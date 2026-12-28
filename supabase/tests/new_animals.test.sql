-- pgTAP: the animals a player won and was not told about yet (#2586). Each player is told about
-- their own, once; the hare, a relay and a result without points announce nothing.
begin;
select plan(17);

select ok(not has_function_privilege('anon', 'my_new_animals()', 'execute'),
  'a visitor cannot ask what is new');
select ok(not has_function_privilege('anon', 'mark_my_animals_seen(text[])', 'execute'),
  'a visitor marks nothing');

insert into auth.users (id, email) values
  ('2586a000-0000-0000-0000-000000000001', 'unlock-1@example.test'),
  ('2586a000-0000-0000-0000-000000000002', 'unlock-2@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('2586a000-0000-0000-0000-000000000001', 'Unlock 1', now()),
  ('2586a000-0000-0000-0000-000000000002', 'Unlock 2', now());
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('2586c000-0000-0000-0000-000000000001', 'unlock', 'Unlock', '2036-06-01', '2036-06-02');
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select ('2586e000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
       '2586c000-0000-0000-0000-000000000001', 'unlock-' || n, discipline, 'F',
       '2036-06-01 10:00+00'::timestamptz + n * interval '1 hour', '2036-06-01 10:00+00'
from unnest(array['Javelot', 'Javelot', 'Saut à la perche', '1500 m', 'Relais 4x100 m', 'Triple saut'])
  with ordinality as t (discipline, n);
-- Player 1: two finals of the throws (the javelin first), nothing in the vertical jumps, points in
-- the middle distance (the hare), in a relay, and in the triple jump.
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select '2586a000-0000-0000-0000-000000000001', '2586c000-0000-0000-0000-000000000001',
       ('2586e000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'prediction', points, 'test'
from (values (1, 3), (2, 5), (3, 0), (4, 2), (5, 4), (6, 1)) t (n, points);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"2586a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select results_eq(
  $$select animal, discipline, gender from my_new_animals() order by animal$$,
  $$values ('kangourou', 'Triple saut', 'F'), ('ours', 'Javelot', 'F')$$,
  'each animal won, once, with the first final that gave it');

select set_config('request.jwt.claims',
  '{"sub":"2586a000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is_empty($$select * from my_new_animals()$$, 'nothing of another player is told');
select lives_ok($$select mark_my_animals_seen(array['ours'])$$, 'another player marks their own');

select set_config('request.jwt.claims',
  '{"sub":"2586a000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from my_new_animals()), 2, 'which leaves the first player''s alone');
select lives_ok($$select mark_my_animals_seen(array['ours'])$$, 'an animal is marked as seen');
select lives_ok($$select mark_my_animals_seen(array['ours', 'kangourou'])$$, 'twice is harmless');
select is_empty($$select * from my_new_animals()$$, 'an animal seen is not told again');
select is((select array_agg(a order by a) from player_details, unnest(seen_animals) a
           where profile_id = '2586a000-0000-0000-0000-000000000001'),
  array['kangourou', 'ours'], 'each is kept once');
select throws_ok($$select mark_my_animals_seen(array['licorne'])$$, '23514', null,
  'only the animals of the game are kept');

-- A player can also write their own row directly (#2824): the list stays as short.
select lives_ok($$update player_details set seen_animals = array_fill('ours'::text, array[1000])
                  || array['chat', 'ours']$$, 'a long list written directly is taken');
select is((select array_agg(a order by a) from player_details, unnest(seen_animals) a),
  array['chat', 'ours'], 'and each animal is kept once');
select lives_ok($$select mark_my_animals_seen(array['kangourou', 'ours'])$$,
  'an animal is still marked after it');
select is((select array_agg(a order by a) from player_details, unnest(seen_animals) a),
  array['chat', 'kangourou', 'ours'], 'next to the others');
reset role;
delete from player_details where profile_id = '2586a000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$insert into player_details (profile_id, seen_animals)
                  values ('2586a000-0000-0000-0000-000000000001', array_fill('ours'::text, array[1000]))$$,
  'a long list in a new row is taken');
select is((select seen_animals from player_details), array['ours'], 'and kept once too');

select * from finish();
rollback;
