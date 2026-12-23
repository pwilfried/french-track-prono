-- pgTAP: the notifications of a Manager replacement (#2271). The invitee is told once, with who
-- goes, the league and the deadline, nothing of the team; the player the creator wants replaced
-- is told of the notice (#2263); once the team is taken, the one who invited and the player
-- replaced are told. Never for an invitation cancelled, declined or expired; the « Manager »
-- setting and the devices are respected; invite then cancel in a loop does not flood a player;
-- the push counts in the limit of 3 a day; only the server reads what is due.
--   Players: 1 creator, 2 leaving (member), 3 invitee, 4 invitee without device, 5 invitee with
--   « Manager » off, 6 invitee.
-- Rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email)
select ('c2271c22-0000-0000-0000-00000000000' || n)::uuid, 'relay' || n || '@example.test'
from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('c2271c22-0000-0000-0000-00000000000' || n)::uuid, 'Relais ' || n, now()
from generate_series(1, 6) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
select 'https://push.example.test/relay-' || n, ('c2271c22-0000-0000-0000-00000000000' || n)::uuid,
  'key', 'auth'
from generate_series(1, 6) n where n <> 4;
insert into reminder_settings (user_id, manager)
values ('c2271c22-0000-0000-0000-000000000005', false);

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('c2271c22-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2271c22-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
create function pg_temp.pending(p_n int) returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where leaving_id = ('c2271c22-0000-0000-0000-00000000000' || p_n)::uuid and status = 'pending'
$$;
grant execute on function pg_temp.player(int), pg_temp.as_player(int), pg_temp.pending(int)
  to authenticated;

insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at) values
  ('c2271c22-0000-0000-0000-0000000000f1', 'Ligue du Relais', pg_temp.player(1), '{}',
   now() - interval '5 days');
insert into manager_members (league_id, user_id) values
  ('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(1)),
  ('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2));

-- What the job would send, for these players and these kinds. private.reminder_due() writes the
-- messages the daily limit drops: called as the server.
create temp table due (user_id uuid, kind text, ref text, payload jsonb);
create function pg_temp.refresh() returns void language sql as $$
  delete from due;
  insert into due
    select d.user_id, d.kind, d.ref, d.payload from private.reminder_due() d
    where d.user_id::text like 'c2271c22-%' and d.kind like 'replacement_%';
$$;
-- The job marks what it sent.
create function pg_temp.sent() returns void language sql as $$
  insert into reminder_log (user_id, kind, evening, ref)
  select user_id, kind, current_date, ref from due on conflict do nothing;
$$;

-- 1. Only the server reads what is due.
select ok(not has_function_privilege('anon', 'private.manager_replacement_due(timestamptz)',
  'execute'), 'a visitor cannot read the replacement notifications due');
select ok(not has_function_privilege('authenticated',
  'private.manager_replacement_due(timestamptz)', 'execute'),
  'a player cannot read the replacement notifications due');

-- 2. Player 2 asks to go and invites player 3: player 3 is told, once.
set local role authenticated;
select pg_temp.as_player(2);
select invite_manager_replacement('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2),
  'Relais 3');
reset role;
create temp table first_invitation as select pg_temp.pending(2) as id;
grant select on first_invitation to authenticated;
select pg_temp.refresh();

select is((select count(*)::int from due where user_id = pg_temp.player(3)), 1,
  'the invitee is told of the invitation');
select is((select kind from due where user_id = pg_temp.player(3)), 'replacement_invite',
  'as an invitation');
select is((select ref from due where user_id = pg_temp.player(3)),
  (select id::text from first_invitation), 'tagged by invitation');
select is((select payload ->> 'leaving_pseudo' || ' / ' || (payload ->> 'league_name')
           from due where user_id = pg_temp.player(3)),
  'Relais 2 / Ligue du Relais', 'saying who goes and in which league');
select ok((select payload ? 'expires_at' and payload ->> 'takes_over_at' is null
           from due where user_id = pg_temp.player(3)), 'with the deadline to answer');
select ok((select not (payload ?| array['athletes', 'budget', 'points', 'rank', 'lineup'])
           from due where user_id = pg_temp.player(3)), 'nothing of the team');
select is((select count(*)::int from due where user_id <> pg_temp.player(3)), 0,
  'nobody else is told');

select pg_temp.sent();
select pg_temp.refresh();
select is((select count(*)::int from due), 0, 'not told twice');

-- 3. Cancel and invite again in a loop: no second notification within 24 hours.
set local role authenticated;
select pg_temp.as_player(2);
select cancel_manager_replacement((select id from first_invitation));
select invite_manager_replacement('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2),
  'Relais 3');
reset role;
select pg_temp.refresh();
select is((select count(*)::int from due where user_id = pg_temp.player(3)), 0,
  'invite, cancel and invite again does not flood the invitee');

-- 4. An invitation withdrawn, declined or expired before the job ran is never told.
set local role authenticated;
select pg_temp.as_player(2);
select cancel_manager_replacement(pg_temp.pending(2));
select invite_manager_replacement('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2),
  'Relais 6');
select cancel_manager_replacement(pg_temp.pending(2));
reset role;
insert into manager_replacements (league_id, leaving_id, invitee_id, invited_by, status,
                                  created_at, expires_at)
values
  ('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(1), pg_temp.player(6),
   pg_temp.player(1), 'declined', now() - interval '1 hour', now() + interval '47 hours'),
  ('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(1), pg_temp.player(6),
   pg_temp.player(1), 'pending', now() - interval '49 hours', now() - interval '1 hour');
select pg_temp.refresh();
select is((select count(*)::int from due where user_id = pg_temp.player(6)), 0,
  'an invitation cancelled, declined or expired is never told');
update manager_replacements set status = 'expired'
where leaving_id = pg_temp.player(1) and status = 'pending';

-- 5. The settings: « Manager » off, or no device, nothing.
set local role authenticated;
select pg_temp.as_player(2);
select invite_manager_replacement('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2),
  'Relais 5');
reset role;
select pg_temp.refresh();
select is((select count(*)::int from due where user_id = pg_temp.player(5)), 0,
  'a player with the « Manager » family off is not told');
set local role authenticated;
select pg_temp.as_player(2);
select cancel_manager_replacement(pg_temp.pending(2));
select invite_manager_replacement('c2271c22-0000-0000-0000-0000000000f1', pg_temp.player(2),
  'Relais 4');
select cancel_manager_replacement(pg_temp.pending(2));
reset role;
select pg_temp.refresh();
select is((select count(*)::int from due where user_id = pg_temp.player(4)), 0,
  'a player without a device is not told');

-- 6. The creator invites player 6 for player 2 (#2263): player 2 is told of the notice, player 6
-- of the invitation and of when the team is free.
insert into manager_replacements (id, league_id, leaving_id, invitee_id, invited_by,
                                  notice_until, expires_at)
values ('c2271c22-0000-0000-0000-0000000000e1', 'c2271c22-0000-0000-0000-0000000000f1',
        pg_temp.player(2), pg_temp.player(6), pg_temp.player(1), now() + interval '48 hours',
        now() + interval '96 hours');
select pg_temp.refresh();
select is((select kind || ' ' || (payload ->> 'invitee_pseudo') from due
           where user_id = pg_temp.player(2)),
  'replacement_notice Relais 6', 'the player the creator wants replaced is told who would take over');
select ok((select (payload ->> 'takes_over_at')::timestamptz > now() + interval '47 hours'
           from due where user_id = pg_temp.player(2)), 'and until when to refuse');
select ok((select kind = 'replacement_invite' and payload ->> 'takes_over_at' is not null
           from due where user_id = pg_temp.player(6)),
  'the invitee is told when the team is free');
select pg_temp.sent();

-- 7. The team is taken: the creator who invited and the player replaced are told, not the invitee.
update manager_replacements set status = 'accepted', answered_at = now()
where id = 'c2271c22-0000-0000-0000-0000000000e1';
select pg_temp.refresh();
select is((select count(*)::int from due where kind = 'replacement_done'), 2,
  'two told of the takeover');
select is((select payload ->> 'replaced' from due where user_id = pg_temp.player(2)), 'true',
  'the player replaced, as such');
select is((select payload ->> 'replaced' || ' ' || (payload ->> 'invitee_pseudo') from due
           where user_id = pg_temp.player(1)), 'false Relais 6',
  'the creator who invited, with who took the team');
select is((select count(*)::int from due where user_id = pg_temp.player(6)), 0,
  'the new player is not told');
select pg_temp.sent();

-- The player who goes invited themselves: told once.
insert into manager_replacements (id, league_id, leaving_id, invitee_id, invited_by, status,
                                  answered_at)
values ('c2271c22-0000-0000-0000-0000000000e2', 'c2271c22-0000-0000-0000-0000000000f1',
        pg_temp.player(1), pg_temp.player(3), pg_temp.player(1), 'accepted', now());
select pg_temp.refresh();
select is((select count(*)::int from due where ref = 'c2271c22-0000-0000-0000-0000000000e2'), 1,
  'the player who invited themselves is told once');
delete from manager_replacements where id = 'c2271c22-0000-0000-0000-0000000000e2';

-- 8. The limit of 3 a day: past it, the invitation is dropped (written, never sent).
insert into reminder_log (user_id, kind, evening, ref)
select pg_temp.player(5), 'trophy', current_date, 'relay-' || n from generate_series(1, 3) n;
update reminder_settings set manager = true where user_id = pg_temp.player(5);
insert into manager_replacements (id, league_id, leaving_id, invitee_id, invited_by)
values ('c2271c22-0000-0000-0000-0000000000e3', 'c2271c22-0000-0000-0000-0000000000f1',
        pg_temp.player(1), pg_temp.player(5), pg_temp.player(1));
select pg_temp.refresh();
select is((select count(*)::int from due where user_id = pg_temp.player(5)), 0,
  'past 3 pushes today, the invitation is not sent');
select ok(exists (select 1 from reminder_log where user_id = pg_temp.player(5)
                  and kind = 'replacement_invite' and dropped),
  'it is dropped for good: it counts as a message that may be dropped');

select * from finish();
rollback;
