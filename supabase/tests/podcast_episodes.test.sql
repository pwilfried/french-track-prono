-- pgTAP: the podcast episodes proposed as announcements (#1329). Admins read the feed address
-- and the proposals and settle them; a player sees and changes nothing; the content is bounded.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('f1329000-0000-0000-0000-000000000001', 'player@example.test'),
  ('f1329000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f1329000-0000-0000-0000-000000000001', 'Joueur1329', now()),
  ('f1329000-0000-0000-0000-000000000002', 'Admin1329', now());
update profiles set is_admin = true where id = 'f1329000-0000-0000-0000-000000000002';

-- The server side (service_role) stores the episodes; the content is bounded.
set local role service_role;
insert into podcast_episodes (guid, title, subtitle, link, published_at)
  values ('ep-1', 'Épisode 1', 'Un entretien', 'https://example.test/ep1', now());
select throws_ok($$ insert into podcast_episodes (guid, title, link, published_at)
                    values ('ep-1', 'Doublon', 'https://example.test/ep1b', now()) $$,
  '23505', null, 'an episode already proposed is not stored twice');
select throws_ok($$ insert into podcast_episodes (guid, title, link, published_at)
                    values ('ep-2', 'Lien http', 'http://example.test/ep2', now()) $$,
  '23514', null, 'a link that is not https is refused');
select throws_ok($$ insert into podcast_episodes (guid, title, link, published_at)
                    values ('ep-3', repeat('t', 61), 'https://example.test/ep3', now()) $$,
  '23514', null, 'a title over 60 characters is refused');
reset role;

-- A player reads and changes nothing.
select set_config('request.jwt.claims',
  json_build_object('sub', 'f1329000-0000-0000-0000-000000000001', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
select is((select count(*) from podcast_episodes), 0::bigint, 'a player sees no proposal');
select is((select count(*) from podcast_settings), 0::bigint, 'a player does not see the feed address');
select throws_ok($$ insert into podcast_episodes (guid, title, link, published_at)
                    values ('ep-4', 'Triche', 'https://example.test/ep4', now()) $$,
  '42501', null, 'a player cannot insert a proposal');
update podcast_settings set feed_url = 'https://example.test/feed.xml' where id;
select is((select feed_url from podcast_settings where id), null, 'a player cannot set the feed');
reset role;

-- An admin reads, sets the feed and settles once.
select set_config('request.jwt.claims',
  json_build_object('sub', 'f1329000-0000-0000-0000-000000000002', 'role', 'authenticated', 'aal', 'aal2')::text, true);
set local role authenticated;
update podcast_settings set feed_url = 'https://example.test/feed.xml' where id;
select is((select feed_url from podcast_settings where id), 'https://example.test/feed.xml',
  'an admin sets the feed address');
update podcast_episodes set status = 'dismissed' where guid = 'ep-1';
select is((select status from podcast_episodes where guid = 'ep-1'), 'dismissed',
  'an admin settles a proposal');
select throws_ok($$ update podcast_settings set feed_url = 'http://example.test/feed.xml' where id $$,
  '23514', null, 'a feed address that is not https is refused');

select * from finish();
rollback;
