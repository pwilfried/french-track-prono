-- pgTAP: the admin blocks, unblocks and deletes a player (#343).
begin;
select plan(15);

insert into auth.users (id, email) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'admin-mod@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'fred@example.test'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'gina@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'Admin Mod', now(), true),
  ('eeeeeeee-0000-0000-0000-000000000002', 'Frédo', now(), false),
  ('eeeeeeee-0000-0000-0000-000000000003', 'Gina', now(), false);

-- Fred and Gina share a league and both have points.
insert into leagues (id, name, owner_id) values
  ('eeeeeeee-1111-0000-0000-000000000001', 'Ligue Mod', 'eeeeeeee-0000-0000-0000-000000000003');
insert into league_members (league_id, user_id, role) values
  ('eeeeeeee-1111-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000003', 'owner'),
  ('eeeeeeee-1111-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000002', 'member');
-- In a coming competition: a league is created only on an active one (#614), and a blocked player
-- leaves the rankings of the season under way, not of the finished ones (#2380).
insert into competitions (slug, name, starts_on, ends_on)
values ('test-player-moderation', 'Test', current_date + 10, current_date + 11);
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select id, 'test-player-moderation', '100 m', 'F', 'final', now() + interval '10 days',
       now() + interval '10 days'
from competitions where slug = 'test-player-moderation';
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select u, e.competition_id, e.id, 'prediction', 10, 'prediction'
from (values ('eeeeeeee-0000-0000-0000-000000000002'::uuid), ('eeeeeeee-0000-0000-0000-000000000003'::uuid)) v(u),
     (select id, competition_id from events where slug = 'test-player-moderation') e;

set local role authenticated;

-- A player cannot moderate, nor unblock themselves.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select * from admin_list_players()$$, '42501', null, 'a player cannot list players');
select throws_ok($$select admin_suspend_player('eeeeeeee-0000-0000-0000-000000000003', 'for_good', 'Spam')$$,
  '42501', null, 'a player cannot block');
select throws_ok($$update profiles set blocked_at = now() where id = auth.uid()$$,
  '42501', null, 'a player cannot change the blocked flag');

-- The admin finds Fred without the accent, then blocks him.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select points::int from admin_list_players() where pseudo = 'Frédo'), 10, 'the list gives the points of each player');
select lives_ok($$select admin_suspend_player('eeeeeeee-0000-0000-0000-000000000002', 'for_good', 'Spam')$$,
  'the admin blocks a player');
select is((select blocked from admin_list_players() where pseudo = 'Frédo'), true, 'the player shows as blocked');
select is((select payload->>'action' from admin_actions where action = 'moderate_player' order by at desc limit 1),
  'suspend', 'the block is logged, as a suspension for good');
select throws_ok($$select admin_suspend_player('eeeeeeee-0000-0000-0000-000000000001', 'for_good', 'Spam')$$,
  'P0002', null, 'an admin cannot be blocked');

-- Gina no longer sees Fred in the rankings or in her league.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from score_events where user_id = 'eeeeeeee-0000-0000-0000-000000000002'),
  0, 'a blocked player leaves the rankings');
select is((select count(*)::int from league_members where league_id = 'eeeeeeee-1111-0000-0000-000000000001'),
  1, 'a blocked player leaves the league ranking');

-- Fred himself cannot join a league.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select create_league('Ligue de Fred', array['test-player-moderation'])$$, 'FT014', null,
  'a blocked player creates no league');

-- Unblocked, he is back.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_lift_suspension('eeeeeeee-0000-0000-0000-000000000002')$$,
  'the admin unblocks');
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from score_events where user_id = 'eeeeeeee-0000-0000-0000-000000000002'),
  1, 'an unblocked player is back in the rankings');

-- The admin deletes Gina's account: her league goes to Fred.
select set_config('request.jwt.claims',
  '{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_delete_player('eeeeeeee-0000-0000-0000-000000000003', 'Pseudo inapproprié')$$,
  'the admin deletes a player');
reset role;
select is((select owner_id from leagues where id = 'eeeeeeee-1111-0000-0000-000000000001'),
  'eeeeeeee-0000-0000-0000-000000000002'::uuid, 'her league goes to the oldest other member');

select * from finish();
rollback;
