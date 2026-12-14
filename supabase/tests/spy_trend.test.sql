-- pgTAP: the spy (#1493). Before the lock, the player who played the spy in a league gets only the
-- trend of its members (per place: athlete, how many picked it; and how many predictions), never
-- a podium of another player, even by calling the database directly. After the lock, the
-- consensus of the league is unchanged.
-- #1518: the trend is a snapshot taken when the spy is played, read back without a change; the
-- spy is refused, and stays in the hand, while fewer than 3 other members have predicted.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(24);

insert into auth.users (id, email) values
  ('eeee1493-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1493-0000-0000-0000-000000000002', 'bob@example.test'),
  ('eeee1493-0000-0000-0000-000000000003', 'cleo@example.test'),
  ('eeee1493-0000-0000-0000-000000000004', 'dave@example.test'),
  ('eeee1493-0000-0000-0000-000000000005', 'eve@example.test'),
  ('eeee1493-0000-0000-0000-000000000006', 'finn@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('eeee1493-0000-0000-0000-000000000001', 'Anna', now()),
  ('eeee1493-0000-0000-0000-000000000002', 'Bob', now()),
  ('eeee1493-0000-0000-0000-000000000003', 'Cleo', now()),
  ('eeee1493-0000-0000-0000-000000000004', 'Dave', now()),
  ('eeee1493-0000-0000-0000-000000000005', 'Eve', now()),
  ('eeee1493-0000-0000-0000-000000000006', 'Finn', now());

-- An open event of the seed competition and its first three athletes (a, b, c by id).
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select 'eeee1493-0000-0000-0000-0000000000e1', c.id, 'test-spy-1', '100 m', 'F',
       now() + interval '1 day', now() + interval '1 hour'
from competitions c where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select 'eeee1493-0000-0000-0000-0000000000e1', x.athlete_id
from entries x where x.event_id = (select id from events where slug = 'f-100m');
create function athlete(p_n int) returns uuid language sql stable as $$
  select athlete_id from entries where event_id = 'eeee1493-0000-0000-0000-0000000000e1'
  order by athlete_id offset p_n - 1 limit 1
$$;

-- Anna (a b c), Bob (b a c), Cleo (a c b); Dave (c b a), outside the league.
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('eeee1493-0000-0000-0000-000000000004', 'eeee1493-0000-0000-0000-0000000000e1', athlete(3), athlete(2), athlete(1)),
  ('eeee1493-0000-0000-0000-000000000001', 'eeee1493-0000-0000-0000-0000000000e1', athlete(1), athlete(2), athlete(3)),
  ('eeee1493-0000-0000-0000-000000000002', 'eeee1493-0000-0000-0000-0000000000e1', athlete(2), athlete(1), athlete(3)),
  ('eeee1493-0000-0000-0000-000000000003', 'eeee1493-0000-0000-0000-0000000000e1', athlete(1), athlete(3), athlete(2));

-- A league of Anna, Bob, Cleo, Eve and Finn counting the competition, Anna's prediction added to
-- it; Eve and Finn have not predicted yet. Dave is not a member.
insert into leagues (id, name, owner_id) values
  ('eeee1493-0000-0000-0000-0000000000a1', 'Amis', 'eeee1493-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id)
select 'eeee1493-0000-0000-0000-0000000000a1', u
from unnest(array['eeee1493-0000-0000-0000-000000000001', 'eeee1493-0000-0000-0000-000000000002',
                  'eeee1493-0000-0000-0000-000000000003', 'eeee1493-0000-0000-0000-000000000005',
                  'eeee1493-0000-0000-0000-000000000006']::uuid[]) u
on conflict do nothing;

-- Break check v0.43 (#1503): a second league of Bob and Anna, where Anna played no spy, and a
-- second open event of the seed competition.
insert into leagues (id, name, owner_id) values
  ('eeee1493-0000-0000-0000-0000000000a2', 'Duo', 'eeee1493-0000-0000-0000-000000000002');
insert into league_members (league_id, user_id)
select 'eeee1493-0000-0000-0000-0000000000a2', u
from unnest(array['eeee1493-0000-0000-0000-000000000001', 'eeee1493-0000-0000-0000-000000000002']::uuid[]) u
on conflict do nothing;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select 'eeee1493-0000-0000-0000-0000000000e2', c.id, 'test-spy-2', '100 m', 'M',
       now() + interval '1 day', now() + interval '1 hour'
from competitions c where c.slug = 'ultimate-championship-2026';

-- Both leagues count the competition; Anna's prediction of the first event is added to both.
insert into league_competitions (league_id, competition_id)
select l, c.id from competitions c,
     unnest(array['eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000a2']::uuid[]) l
where c.slug = 'ultimate-championship-2026'
on conflict do nothing;
insert into league_predictions (league_id, user_id, event_id)
select l, 'eeee1493-0000-0000-0000-000000000001', 'eeee1493-0000-0000-0000-0000000000e1'
from unnest(array['eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000a2']::uuid[]) l
on conflict do nothing;

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function trend() returns table (place smallint, athlete uuid, picks int, mine boolean, total int)
language sql as $$
  select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1',
                                 'eeee1493-0000-0000-0000-0000000000e1')
$$;
create function spy(p_league text) returns void language sql as $$
  select play_league_joker(('eeee1493-0000-0000-0000-0000000000' || p_league)::uuid,
                           'eeee1493-0000-0000-0000-0000000000e1', 'spy')
$$;
grant execute on function act_as(text), athlete(int), trend(), spy(text) to authenticated;

select ok(not has_function_privilege('anon', 'league_spy_trend(uuid, uuid)', 'execute'),
          'a visitor never reads a trend');
select is((select array_agg(p.parameter_name::text order by p.ordinal_position)
           from information_schema.routines r
           join information_schema.parameters p on p.specific_name = r.specific_name
           where r.routine_name = 'league_spy_trend' and p.parameter_mode = 'OUT'),
          array['place', 'athlete', 'picks', 'mine', 'total'],
          'the trend has no podium column, only a place, an athlete and counts');

set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000001');

-- #1518: below 3 other predictions in the league, the spy is refused and stays in the hand.
select throws_ok($$select spy('a1')$$, 'FT075', null,
                 'with 2 other predictions in the league, the spy is refused');
select throws_ok($$select spy('a2')$$, 'FT075', null,
                 'in a league of two, the spy never gives the podium of the other member');
select is((select count(*)::int from league_joker_plays
           where user_id = 'eeee1493-0000-0000-0000-000000000001' and kind = 'spy'), 0,
          'a spy refused is not spent');

-- Eve predicts (c b a): 3 other predictions, Anna plays the spy.
reset role;
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('eeee1493-0000-0000-0000-000000000005', 'eeee1493-0000-0000-0000-0000000000e1', athlete(3), athlete(1), athlete(2));
set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000001');
select lives_ok($$select spy('a1')$$, 'with 3 other predictions in the league, the spy is played');

select throws_ok(
  $$select * from event_consensus('eeee1493-0000-0000-0000-0000000000e1', 'eeee1493-0000-0000-0000-0000000000a1')$$,
  'FT033', null, 'with the spy, the podiums of the league stay hidden before the lock');
select throws_ok(
  $$select * from event_consensus('eeee1493-0000-0000-0000-0000000000e1')$$,
  'FT033', null, 'with the spy, the podiums of everybody stay hidden before the lock');

select is((select count(*)::int from trend() t where place = 1), 3,
          'the trend gives each athlete picked at a place once');
select is((select picks from trend() t where place = 1 and athlete = athlete(1)), 2,
          'two members put a first');
select is((select picks from trend() t where place = 1 and athlete = athlete(2)), 1,
          'one member put b first');
select is((select distinct total from trend() t), 4, 'the trend gives how many predictions');
select is((select array_agg(athlete order by place) from trend() t where mine),
          array[athlete(1), athlete(2), athlete(3)], 'the spy sees which picks are hers');
select is((select count(*)::int from trend() t where t.picks = 1 and not t.mine), 3,
          'the other podiums come back as counts per place, never as rows');
select ok(not exists (select 1 from trend() t where place = 3 and athlete = athlete(1)),
          'the podium of a player outside the league is not in its trend');

-- #1518: Finn predicts and Bob changes his podium; Anna reads again, plays the spy again: the
-- trend is the one kept when she played it.
reset role;
create temp table first_read as select * from trend();
grant select on first_read to authenticated;
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('eeee1493-0000-0000-0000-000000000006', 'eeee1493-0000-0000-0000-0000000000e1', athlete(3), athlete(2), athlete(1));
update predictions set p1 = athlete(3), p2 = athlete(2), p3 = athlete(1)
where user_id = 'eeee1493-0000-0000-0000-000000000002' and event_id = 'eeee1493-0000-0000-0000-0000000000e1';
set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000001');
select lives_ok($$select spy('a1')$$, 'playing the spy again changes nothing');
select results_eq('select * from trend() order by 1, 2', 'select * from first_read order by 1, 2',
                  'a new or changed prediction does not change the trend the spy reads');

-- Break check v0.43 (#1503): the spy of a league and an event opens nothing else.
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a2', 'eeee1493-0000-0000-0000-0000000000e1')$$,
  'FT033', null, 'the spy played in one league gives no trend of another league of the player');
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000e2')$$,
  'FT033', null, 'the spy played on one event gives no trend of another event');
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1', 'not-a-uuid')$$,
  '22P02', null, 'a malformed event id is refused');

select act_as('eeee1493-0000-0000-0000-000000000002');
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000e1')$$,
  'FT033', null, 'no trend without the spy');

select act_as('eeee1493-0000-0000-0000-000000000004');
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'no trend of a league the player is not a member of');

-- The event locks: the consensus of the league is as before.
reset role;
update events set lock_at = now() - interval '1 minute', starts_at = now()
where id = 'eeee1493-0000-0000-0000-0000000000e1';
set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000002');
select is((select count(*)::int from event_consensus('eeee1493-0000-0000-0000-0000000000e1',
                                                     'eeee1493-0000-0000-0000-0000000000a1')), 5,
          'after the lock, the members read the podiums of the league');

-- Break check v0.43 (#1503): a player who left the league keeps no trend, spy played or not.
reset role;
update events set lock_at = now() + interval '1 hour', starts_at = now() + interval '1 day'
where id = 'eeee1493-0000-0000-0000-0000000000e1';
update league_memberships set left_at = now()
where league_id = 'eeee1493-0000-0000-0000-0000000000a1'
  and user_id = 'eeee1493-0000-0000-0000-000000000001';
set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000001');
select throws_ok(
  $$select * from league_spy_trend('eeee1493-0000-0000-0000-0000000000a1', 'eeee1493-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'a player who left the league reads no trend of it');

select * from finish();
rollback;
