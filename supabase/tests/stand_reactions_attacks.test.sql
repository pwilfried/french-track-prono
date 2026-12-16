-- pgTAP: break check of v0.53 (#1807). Replays, straight against the database, what a player
-- would try to get round the reactions of the stand (#1728), their moderation and the community
-- block (#1727): write in someone else's name, move a reaction where it is not allowed, remove
-- someone else's, act outside one's league, play the admin, vote out of bounds, publish an
-- announcement too long or with code inside. Every attack here is refused.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(32);

insert into auth.users (id, email) values
  ('f8070000-0000-0000-0000-000000000001', 'ana807@example.test'),
  ('f8070000-0000-0000-0000-000000000002', 'bob807@example.test'),
  ('f8070000-0000-0000-0000-000000000003', 'cid807@example.test'),
  ('f8070000-0000-0000-0000-000000000004', 'admin807@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('f8070000-0000-0000-0000-000000000001', 'Ana807', now()),
  ('f8070000-0000-0000-0000-000000000002', 'Bob807', now()),
  ('f8070000-0000-0000-0000-000000000003', 'Cid807', now()),
  ('f8070000-0000-0000-0000-000000000004', 'Admin807', now());
update profiles set is_admin = true where id = 'f8070000-0000-0000-0000-000000000004';

-- A locked event with Ana's and Bob's predictions, an open one with Cid's.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select v.id, c.id, v.slug, '100 m', 'F', now() + interval '1 day', v.lock_at
from competitions c,
     (values ('f8070000-0000-0000-0000-0000000000e1'::uuid, 'test-807-locked',
              now() - interval '1 minute'),
             ('f8070000-0000-0000-0000-0000000000e2'::uuid, 'test-807-open',
              now() + interval '1 hour')) v (id, slug, lock_at)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select e.id, en.athlete_id
from entries en, (values ('f8070000-0000-0000-0000-0000000000e1'::uuid),
                         ('f8070000-0000-0000-0000-0000000000e2'::uuid)) e (id)
where en.event_id = (select id from events where slug = 'f-100m');
insert into predictions (id, user_id, event_id, p1, p2, p3)
select v.id, v.user_id, v.event_id, a[1], a[2], a[3]
from (select array_agg(athlete_id order by athlete_id) a from entries
      where event_id = (select id from events where slug = 'f-100m')) x,
     (values ('f8070000-0000-0000-0000-0000000000a1'::uuid,
              'f8070000-0000-0000-0000-000000000001'::uuid,
              'f8070000-0000-0000-0000-0000000000e1'::uuid),
             ('f8070000-0000-0000-0000-0000000000a2'::uuid,
              'f8070000-0000-0000-0000-000000000002'::uuid,
              'f8070000-0000-0000-0000-0000000000e1'::uuid),
             ('f8070000-0000-0000-0000-0000000000a3'::uuid,
              'f8070000-0000-0000-0000-000000000003'::uuid,
              'f8070000-0000-0000-0000-0000000000e2'::uuid)) v (id, user_id, event_id);
-- The predictions are in: the first event locks (the lock trigger refuses them afterwards).
update events set lock_at = now() - interval '1 minute'
where id = 'f8070000-0000-0000-0000-0000000000e1';

-- A private league of Ana and Bob, with one moment; Cid is not in it.
create temp table ctx (league uuid, reaction uuid, poll uuid, announcement uuid);
grant all on ctx to authenticated, anon;
with l as (insert into leagues (name, owner_id)
           values ('Tribune 807', 'f8070000-0000-0000-0000-000000000001') returning id)
insert into ctx (league) select id from l;
insert into league_members (league_id, user_id, role)
select league, 'f8070000-0000-0000-0000-000000000001'::uuid, 'owner'::league_role from ctx
union all
select league, 'f8070000-0000-0000-0000-000000000002'::uuid, 'member'::league_role from ctx;
insert into league_moments (league_id, key, kind, user_id)
select league, 'new_leader:e807:ana', 'new_leader', 'f8070000-0000-0000-0000-000000000001'
from ctx;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function act_as(text) to authenticated;

-- 1. Reactions to a revealed prediction.
set local role anon;
select throws_ok(
  $$insert into reactions (prediction_id, user_id, emoji)
    values ('f8070000-0000-0000-0000-0000000000a1', 'f8070000-0000-0000-0000-000000000002', 'clap')$$,
  '42501', null, 'a visitor who is not signed in cannot react');
reset role;

set local role authenticated;
select act_as('f8070000-0000-0000-0000-000000000002');
select lives_ok(
  $$insert into reactions (prediction_id, user_id, emoji)
    values ('f8070000-0000-0000-0000-0000000000a1', 'f8070000-0000-0000-0000-000000000002', 'record')$$,
  'Bob reacts to Ana''s revealed prediction');
select throws_ok(
  $$update reactions set prediction_id = 'f8070000-0000-0000-0000-0000000000a2'
    where user_id = 'f8070000-0000-0000-0000-000000000002'$$,
  '42501', null, 'a player cannot move his reaction onto his own prediction');
select throws_ok(
  $$update reactions set prediction_id = 'f8070000-0000-0000-0000-0000000000a3'
    where user_id = 'f8070000-0000-0000-0000-000000000002'$$,
  '42501', null, 'a player cannot move his reaction onto a prediction not yet revealed');
select throws_ok(
  $$insert into reactions (prediction_id, user_id, emoji)
    values ('f8070000-0000-0000-0000-0000000000a3', 'f8070000-0000-0000-0000-000000000002', 'clap')$$,
  '42501', null, 'a player cannot react to a prediction he cannot see yet');
select throws_ok(
  $$insert into reactions (prediction_id, user_id, emoji)
    values ('f8070000-0000-0000-0000-0000000000ff', 'f8070000-0000-0000-0000-000000000002', 'clap')$$,
  '42501', null, 'a player cannot react to a prediction that does not exist');
select throws_ok(
  $$update reactions set emoji = ''
    where user_id = 'f8070000-0000-0000-0000-000000000002'$$,
  '23514', null, 'an empty reaction is refused');

select act_as('f8070000-0000-0000-0000-000000000003');
update reactions set emoji = 'false_start', user_id = 'f8070000-0000-0000-0000-000000000003'
where user_id = 'f8070000-0000-0000-0000-000000000002';
delete from reactions where user_id = 'f8070000-0000-0000-0000-000000000002';
select results_eq(
  $$select user_id::text, emoji from reactions
    where prediction_id = 'f8070000-0000-0000-0000-0000000000a1'$$,
  $$values ('f8070000-0000-0000-0000-000000000002'::text, 'record'::text)$$,
  'nobody changes, takes over or removes someone else''s reaction');
reset role;

-- 2. Reactions to a moment of a league.
set local role authenticated;
select act_as('f8070000-0000-0000-0000-000000000001');
select add_moment_reaction((select league from ctx), 'new_leader:e807:ana', 'record');
select act_as('f8070000-0000-0000-0000-000000000002');
select lives_ok(
  $$select add_moment_reaction((select league from ctx), 'new_leader:e807:ana', 'record')$$,
  'Bob reacts to the moment too');
select lives_ok(
  $$select add_moment_reaction((select league from ctx), 'new_leader:e807:ana', 'record')$$,
  'a second send, from another tab, changes nothing');
select remove_moment_reaction((select league from ctx), 'new_leader:e807:ana', 'record');
select results_eq(
  $$select r.user_id::text from moment_reactions r, ctx c
    where r.league_id = c.league and r.kind = 'emoji'$$,
  $$values ('f8070000-0000-0000-0000-000000000001'::text)$$,
  'removing a reaction removes only one''s own, not the same one from someone else');
select throws_ok($$delete from moment_reactions$$,
  '42501', null, 'a member cannot remove a reaction directly');
select throws_ok(
  $$insert into moment_reactions (league_id, moment_key, user_id, kind, code)
    select league, 'new_leader:e807:ana', 'f8070000-0000-0000-0000-000000000002', 'emoji', 'clap'
    from ctx$$,
  '42501', null, 'a member cannot write a reaction directly, even in his own name');
select throws_ok(
  $$select add_moment_reaction((select league from ctx), 'unknown:moment', 'clap')$$,
  'P0002', null, 'a reaction to a moment that does not exist is refused');
select throws_ok(
  $$select add_moment_reaction((select league from ctx), 'new_leader:e807:ana', null)$$,
  '23502', null, 'a reaction with no code is refused');
reset role;
update ctx set reaction = (select r.id from moment_reactions r, ctx c
                           where r.league_id = c.league and r.kind = 'emoji');

-- Cid, outside the private league, does nothing in it and reads nothing of it.
set local role authenticated;
select act_as('f8070000-0000-0000-0000-000000000003');
select throws_ok(
  $$select remove_moment_reaction((select league from ctx), 'new_leader:e807:ana', 'record')$$,
  '42501', null, 'someone outside the league cannot remove a reaction');
select throws_ok(
  $$select send_moment_message((select league from ctx), 'new_leader:e807:ana', 'rematch')$$,
  '42501', null, 'someone outside the league cannot send a message');
select throws_ok($$select report_moment_reaction((select reaction from ctx))$$,
  'P0002', null, 'someone outside the league cannot report one of its reactions');
select is(
  (select count(*) from moment_reactions r, ctx c where r.league_id = c.league)
  + (select count(*) from league_moments m, ctx c where m.league_id = c.league),
  0::bigint, 'someone outside the private league reads neither its moments nor its reactions');

-- 3. The moderation of the reactions stays the admin's.
select act_as('f8070000-0000-0000-0000-000000000002');
select throws_ok($$select * from admin_list_moment_reports()$$,
  '42501', null, 'a player cannot read the reports');
select throws_ok($$select admin_dismiss_moment_reports((select reaction from ctx))$$,
  '42501', null, 'a player cannot dismiss the reports');
select throws_ok($$update moment_reactions set hidden_at = now()$$,
  '42501', null, 'a player cannot hide a reaction directly');
reset role;
select ok(not has_function_privilege('anon', 'admin_list_moment_reports()', 'execute')
          and not has_function_privilege('anon', 'admin_hide_moment_reaction(uuid)', 'execute')
          and not has_function_privilege('anon', 'admin_dismiss_moment_reports(uuid)', 'execute'),
  'a visitor who is not signed in cannot reach the moderation');

-- 4. Polls and announcements of the community block.
set local role authenticated;
select act_as('f8070000-0000-0000-0000-000000000004');
update ctx set poll = admin_create_poll('Qui gagne le 100 m ?', array['Alpha', 'Bravo'],
  now() + interval '1 day');
select throws_ok(
  $$select admin_publish_announcement('schedule', repeat('a', 61), null, null)$$,
  '22023', null, 'an announcement title longer than 60 characters is refused');
select throws_ok(
  $$select admin_publish_announcement('schedule', '   ', null, null)$$,
  '22023', null, 'a blank announcement title is refused');
select throws_ok(
  $$select admin_publish_announcement('schedule', 'Programme', repeat('é', 121), null)$$,
  '22023', null, 'an announcement subtitle longer than 120 characters is refused');
select throws_ok(
  $$select admin_publish_announcement('schedule', 'Programme', null, 'javascript:alert(1)')$$,
  '22023', null, 'an announcement link that runs code is refused');
update ctx set announcement = admin_publish_announcement('schedule',
  '<script>alert("x")</script> l''été & 🔥', null, null);
select is(
  (select a.title from announcements a, ctx c where a.id = c.announcement),
  '<script>alert("x")</script> l''été & 🔥',
  'special characters in an announcement are kept as plain text');

select act_as('f8070000-0000-0000-0000-000000000002');
select throws_ok($$select vote_poll((select poll from ctx), -1)$$,
  '22023', null, 'a negative answer is refused');
select throws_ok($$select vote_poll('f8070000-0000-0000-0000-0000000000ff', 0)$$,
  'P0002', null, 'a vote on a poll that does not exist is refused');
select throws_ok(
  $$insert into poll_votes (poll_id, user_id, choice)
    select poll, 'f8070000-0000-0000-0000-000000000002', 0 from ctx$$,
  '42501', null, 'a player cannot write a vote directly, past the checks');
reset role;
select ok(not has_function_privilege('anon', 'vote_poll(uuid, int)', 'execute'),
  'a visitor who is not signed in cannot vote');

select * from finish();
rollback;
