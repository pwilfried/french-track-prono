-- pgTAP: a player who refuses the creator's replacement is protected until the next matchday of
-- the league locks (#2286, owner's decision of 23 Dec. 2026). Before, the creator could invite
-- again at once and the player had to refuse again and again. The attacks: invite again right
-- after the refusal, open the place, read the link. An invitation the creator withdrew, or one
-- the invitee declined, is no refusal. The admin keeps the right without condition.
--   Players: 1 creator, 3 inactive, 4 and 6 invitees, 5 admin.
--   League g1: matchdays on c1 (locked 10 days ago) and c2 (in 20 days).
-- Rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email)
select ('c2286c22-0000-0000-0000-00000000000' || n)::uuid, 'rf' || n || '@example.test'
from generate_series(1, 6) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('c2286c22-0000-0000-0000-00000000000' || n)::uuid, 'Refus ' || n, now()
from generate_series(1, 6) n;
update profiles set is_admin = true where id = 'c2286c22-0000-0000-0000-000000000005';

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('c2286c22-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'c2286c22-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.competition(p_n int) returns uuid language sql immutable as $$
  select ('c2286c22-0000-0000-0000-0000000000c' || p_n)::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2286c22-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
create function pg_temp.pending() returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where leaving_id = 'c2286c22-0000-0000-0000-000000000003' and status = 'pending'
$$;
-- How many invitations of player 3's place have that status.
create function pg_temp.count(p_status text) returns int
language sql stable security definer as $$
  select count(*)::int from manager_replacements
  where leaving_id = 'c2286c22-0000-0000-0000-000000000003' and status = p_status
$$;
grant execute on function pg_temp.player(int), pg_temp.league(), pg_temp.competition(int),
  pg_temp.as_player(int), pg_temp.pending(), pg_temp.count(text) to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  (pg_temp.competition(1), 'refus-c1', 'Meeting Refus 1', current_date - 10, current_date - 10),
  (pg_temp.competition(2), 'refus-c2', 'Meeting Refus 2', current_date + 20, current_date + 20);
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Ligue des Refus', pg_temp.player(1), '{}',
        array[pg_temp.competition(1), pg_temp.competition(2)], now() - interval '20 days');
insert into manager_members (league_id, user_id) values
  (pg_temp.league(), pg_temp.player(1)),
  (pg_temp.league(), pg_temp.player(3));
insert into manager_matchdays (league_id, round, competition_id, bonus) values
  (pg_temp.league(), 1, pg_temp.competition(1), false),
  (pg_temp.league(), 2, pg_temp.competition(2), false);

select ok(private.manager_inactive(pg_temp.league(), pg_temp.player(3)),
  'player 3 is inactive');
select ok(not has_function_privilege('authenticated',
  'private.manager_refusal_protects(uuid, uuid)', 'execute'),
  'a player cannot call the protection check directly');

set local role authenticated;

-- An invitation the creator withdraws, or the invitee declines, is no refusal.
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 4'), 'the creator invites a replacement for the inactive player');
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending()),
  'the creator withdraws the invitation');
select is(pg_temp.count('cancelled'), 1, 'a withdrawal is kept as such');
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 4'), 'an invitation withdrawn by the creator is no refusal');
select pg_temp.as_player(4);
select lives_ok(format('select answer_manager_replacement(%L, false)', pg_temp.pending()),
  'the invitee declines');
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 4'), 'an invitation declined by the invitee is no refusal');

-- Player 3 refuses: the creator cannot invite again until the next matchday locks.
select pg_temp.as_player(3);
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending()),
  'the player refuses');
select is(pg_temp.count('refused'), 1, 'the refusal is kept as such');
reset role;
select ok(private.manager_inactive(pg_temp.league(), pg_temp.player(3)),
  'the player is still inactive after the refusal');
set local role authenticated;
select pg_temp.as_player(1);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 6'), 'FT089', null,
  'the creator cannot invite again before the next matchday locks');
select is((select array_agg(user_id) from manager_replaceable(pg_temp.league())),
  array[pg_temp.player(1)], 'the link to replace the player who refused is not shown');
select throws_ok(format('select * from manager_replacement_place(%L, %L)', pg_temp.league(),
  pg_temp.player(3)), '42501', null, 'the creator cannot open the place of a protected player');

-- The admin keeps the right; the player may still ask to go.
select pg_temp.as_player(5);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 6'), 'the admin invites a replacement despite the refusal');
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending()),
  'the admin withdraws it');
select pg_temp.as_player(3);
select is((select array_agg(user_id) from manager_replaceable(pg_temp.league())),
  array[pg_temp.player(3)], 'the player who refused may still hand over their own place');

-- Once a matchday locked after the refusal, the normal rule applies again.
reset role;
update manager_replacements set answered_at = now() - interval '20 days'
where leaving_id = pg_temp.player(3) and status = 'refused';
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Refus 6'), 'after the next matchday locked, the creator invites again');
select is((select array_agg(user_id order by user_id) from manager_replaceable(pg_temp.league())),
  array[pg_temp.player(1), pg_temp.player(3)], 'the link shows again');

select * from finish();
rollback;
