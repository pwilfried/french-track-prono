-- pgTAP: break check of v0.63.1 (#2264), the attacks on the fixes #2263 (the creator replaces an
-- inactive player only, after a notice of 48 hours) and #2271 (the replacement told by push) that
-- the database pushes back. The ones that get through are issues of their own.
--   Players: 1 creator, 2 participant, 3 inactive, 4 invitee, 5 outsider.
--   League f1: no matchday played yet (inactive = no lineup validated and no bid).
-- Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email)
select ('c2264c22-0000-0000-0000-00000000000' || n)::uuid, 'bk' || n || '@example.test'
from generate_series(1, 5) n;
insert into profiles (id, pseudo, age_confirmed_at)
select ('c2264c22-0000-0000-0000-00000000000' || n)::uuid, 'Casseur ' || n, now()
from generate_series(1, 5) n;

create function pg_temp.player(p_n int) returns uuid language sql immutable as $$
  select ('c2264c22-0000-0000-0000-00000000000' || p_n)::uuid
$$;
create function pg_temp.league() returns uuid language sql immutable as $$
  select 'c2264c22-0000-0000-0000-0000000000f1'::uuid
$$;
create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    'c2264c22-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
create function pg_temp.pending(p_n int) returns uuid language sql stable security definer as $$
  select id from manager_replacements
  where leaving_id = ('c2264c22-0000-0000-0000-00000000000' || p_n)::uuid and status = 'pending'
$$;
grant execute on function pg_temp.player(int), pg_temp.league(), pg_temp.as_player(int),
  pg_temp.pending(int) to authenticated;

insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c2264c22-0000-0000-0000-0000000000c1', 'casseur-c1', 'Meeting Casseur', current_date + 20,
   current_date + 20);
insert into athletes (id, slug, name, country_code, gender) values
  ('c2264c22-0000-0000-0000-0000000000a1', 'casseur-athlete-1', 'Athlète Casseur', 'FRA', 'F');
insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.league(), 'Ligue des Casseurs', pg_temp.player(1), '{}',
        array['c2264c22-0000-0000-0000-0000000000c1'::uuid], now() - interval '1 day');
insert into manager_members (league_id, user_id)
select pg_temp.league(), pg_temp.player(n) from generate_series(1, 3) n;

-- The table of invitations is out of reach: a player cannot shorten a notice or erase a refusal.
select ok(not has_table_privilege('authenticated', 'manager_replacements', 'update'),
  'a player cannot change an invitation in the table');
select ok(not has_table_privilege('authenticated', 'manager_replacements', 'insert'),
  'a player cannot write an invitation in the table');
select ok(not has_function_privilege('authenticated',
  'private.manager_replacement_due(timestamptz)', 'execute'),
  'a player cannot read the replacement pushes due');

set local role authenticated;

-- Another participant is not the creator: no right on an inactive player's place.
select pg_temp.as_player(2);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 4'), '42501', null,
  'a participant cannot hand over the team of an inactive player');
-- An outsider learns nothing of who is active: the same refusal for every place.
select pg_temp.as_player(5);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 4'), '42501', null,
  'an outsider cannot hand over a team, and gets no active or inactive answer');

-- The creator cannot hand the place to a participant, nor to themselves.
select pg_temp.as_player(1);
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 1'), 'FT080', null,
  'the creator cannot take the inactive player''s team themselves');

-- The creator invites for the inactive player 3; a second invitation is refused.
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 4'), 'the creator invites for the inactive player');
select throws_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'casseur 4'), 'FT082', null,
  'the creator cannot stack a second invitation on the same place');

-- The creator withdraws: a withdrawal, not a refusal in the player's name.
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(3)),
  'the creator withdraws the invitation');
reset role;
select is((select status from manager_replacements where leaving_id = pg_temp.player(3)),
  'cancelled', 'a withdrawal of the creator is not recorded as the player''s refusal');

-- The player bids during the notice: active again, they keep their team after the 48 hours.
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 4'), 'the creator invites again');
reset role;
insert into manager_bids (league_id, user_id, athlete_id, amount)
values (pg_temp.league(), pg_temp.player(3), 'c2264c22-0000-0000-0000-0000000000a1', 5);
update manager_replacements set notice_until = now() - interval '1 minute'
where id = pg_temp.pending(3);
set local role authenticated;
select pg_temp.as_player(4);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending(3)),
  'FT084', null, 'a player who bid during the notice keeps their team');

-- The invitee cannot take the team once the invitation has expired.
reset role;
delete from manager_bids where league_id = pg_temp.league();
update manager_replacements set expires_at = now() - interval '1 minute'
where id = pg_temp.pending(3);
set local role authenticated;
select pg_temp.as_player(4);
select throws_ok(format('select answer_manager_replacement(%L, true)', pg_temp.pending(3)),
  'FT084', null, 'an expired invitation cannot be taken');

-- A refused invitation is not told any more: the push never reaches anyone after a refusal.
reset role;
update manager_replacements set status = 'expired' where id = pg_temp.pending(3);
insert into push_subscriptions (user_id, endpoint, p256dh, auth)
select pg_temp.player(n), 'https://push.example.test/casseur-' || n, 'k', 'a'
from generate_series(3, 4) n;
set local role authenticated;
select pg_temp.as_player(1);
select lives_ok(format('select invite_manager_replacement(%L, %L, %L)', pg_temp.league(),
  pg_temp.player(3), 'Casseur 4'), 'the creator invites once more');
reset role;
select is((select count(*)::int from private.manager_replacement_due()
           where ref = pg_temp.pending(3)::text), 2,
  'the invitee and the player are both told of a pending invitation');
set local role authenticated;
select pg_temp.as_player(3);
select lives_ok(format('select cancel_manager_replacement(%L)', pg_temp.pending(3)),
  'the player refuses before the push job ran');
reset role;
select is((select count(*)::int from private.manager_replacement_due()
           where payload ->> 'league_id' = pg_temp.league()::text), 0,
  'nobody is told of a refused invitation');

select * from finish();
rollback;
