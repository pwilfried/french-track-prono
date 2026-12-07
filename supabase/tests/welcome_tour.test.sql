-- pgTAP: the welcome tour is marked as seen by the player only (#1340).
begin;
select plan(4);

insert into auth.users (id, email) values
  ('cccccccc-0000-0000-0000-000000001341', 'hana@example.test'),
  ('cccccccc-0000-0000-0000-000000001342', 'ivo@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('cccccccc-0000-0000-0000-000000001341', 'Hana', now()),
  ('cccccccc-0000-0000-0000-000000001342', 'Ivo', now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001341","role":"authenticated","aal":"aal2"}', true);

select lives_ok(
  $$insert into player_details (profile_id, welcome_tour_seen_at)
    values ('cccccccc-0000-0000-0000-000000001341', '2026-12-06T12:00:00Z')$$,
  'a player marks the tour as seen without any other detail');

-- Ivo neither reads nor changes Hana's marker, nor writes one for her.
select set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-0000-0000-000000001342","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from player_details), 0, 'the marker is private');
update player_details set welcome_tour_seen_at = null
  where profile_id = 'cccccccc-0000-0000-0000-000000001341';
select throws_ok(
  $$insert into player_details (profile_id, welcome_tour_seen_at)
    values ('cccccccc-0000-0000-0000-000000001341', now())$$,
  '42501', null, 'nobody marks the tour for another player');
reset role;
select is((select welcome_tour_seen_at from player_details
  where profile_id = 'cccccccc-0000-0000-0000-000000001341'), '2026-12-06T12:00:00Z'::timestamptz,
  'another player cannot clear it');

select * from finish();
rollback;
