-- pgTAP: the spy (#1493). Before the lock, the player who played the spy in a league gets only the
-- trend of its members (per place: athlete, how many picked it; and how many predictions), never
-- a podium of another player, even by calling the database directly. After the lock, the
-- consensus of the league is unchanged.
-- #1518: the trend is a snapshot taken when the spy is played, read back without a change; the
-- spy is refused, and stays in the hand, while fewer than 3 other members have predicted.
-- #1643: the spy shows, at each place, the most picked athlete only, no count; nothing on a tie.
-- The two attacks of the break check of v0.46 (accomplices, two leagues) give no podium back.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(30);

insert into auth.users (id, email) values
  ('eeee1493-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1493-0000-0000-0000-000000000002', 'bob@example.test'),
  ('eeee1493-0000-0000-0000-000000000003', 'cleo@example.test'),
  ('eeee1493-0000-0000-0000-000000000004', 'dave@example.test'),
  ('eeee1493-0000-0000-0000-000000000005', 'eve@example.test'),
  ('eeee1493-0000-0000-0000-000000000006', 'finn@example.test'),
  ('eeee1493-0000-0000-0000-000000000007', 'gus@example.test'),
  ('eeee1493-0000-0000-0000-000000000008', 'hana@example.test'),
  ('eeee1493-0000-0000-0000-000000000009', 'ivan@example.test'),
  ('eeee1493-0000-0000-0000-00000000000a', 'jo@example.test'),
  ('eeee1493-0000-0000-0000-00000000000b', 'vic@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('eeee1493-0000-0000-0000-000000000001', 'Anna', now()),
  ('eeee1493-0000-0000-0000-000000000002', 'Bob', now()),
  ('eeee1493-0000-0000-0000-000000000003', 'Cleo', now()),
  ('eeee1493-0000-0000-0000-000000000004', 'Dave', now()),
  ('eeee1493-0000-0000-0000-000000000005', 'Eve', now()),
  ('eeee1493-0000-0000-0000-000000000006', 'Finn', now()),
  ('eeee1493-0000-0000-0000-000000000007', 'Gus', now()),
  ('eeee1493-0000-0000-0000-000000000008', 'Hana', now()),
  ('eeee1493-0000-0000-0000-000000000009', 'Ivan', now()),
  ('eeee1493-0000-0000-0000-00000000000a', 'Jo', now()),
  ('eeee1493-0000-0000-0000-00000000000b', 'Vic', now());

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
create function trend() returns table (place smallint, athlete uuid)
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
          array['place', 'athlete'],
          'the trend has no podium and no count, only a place and an athlete');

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

-- Anna (a b c), Bob (b a c), Cleo (a c b), Eve (c a b): a is first twice, a is second twice, b and
-- c are third twice each.
select is((select count(*)::int from trend() t where place = 1), 1,
          'the trend gives one athlete per place at most');
select is((select athlete from trend() t where place = 1), athlete(1),
          'the most picked first shows, without a count');
select is((select athlete from trend() t where place = 2), athlete(1),
          'the most picked second shows, without a count');
select ok(not exists (select 1 from trend() t where place = 3),
          'a tie for the most picked shows nothing at that place');
select is((select count(*)::int from league_joker_plays j, jsonb_array_elements(j.spy_trend) x,
                  jsonb_object_keys(x) k
           where j.user_id = 'eeee1493-0000-0000-0000-000000000001' and j.kind = 'spy'
             and k not in ('place', 'athlete')), 0,
          'the snapshot the player reads in her own plays keeps no count either');
select is((select array_agg(athlete order by place) from trend() t), array[athlete(1), athlete(1)],
          'the podium of a player outside the league is not counted (it would tie the first place)');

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

-- #1643: the attacks of the break check of v0.46 (#1497), on two more open events with six
-- athletes (1 to 6 by id). Gus attacks Vic's podium (4 5 6); Hana, Ivan and Jo pick the favourites.
reset role;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select v.id, c.id, v.slug, '100 m', 'F', now() + interval '1 day', now() + interval '1 hour'
from competitions c,
     (values ('eeee1493-0000-0000-0000-0000000000e3'::uuid, 'test-spy-3'),
             ('eeee1493-0000-0000-0000-0000000000e4'::uuid, 'test-spy-4')) as v(id, slug)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select e, a.id
from (select id from athletes order by id limit 6) a,
     unnest(array['eeee1493-0000-0000-0000-0000000000e3',
                  'eeee1493-0000-0000-0000-0000000000e4']::uuid[]) e;
create function six(p_n int) returns uuid language sql stable as $$
  select athlete_id from entries where event_id = 'eeee1493-0000-0000-0000-0000000000e3'
  order by athlete_id offset p_n - 1 limit 1
$$;
create function leaders(p_league text, p_event text) returns table (place smallint, athlete uuid)
language sql as $$
  select * from league_spy_trend(('eeee1493-0000-0000-0000-0000000000' || p_league)::uuid,
                                 ('eeee1493-0000-0000-0000-0000000000' || p_event)::uuid)
$$;
create function gus_spies(p_league text, p_event text) returns void language sql as $$
  select play_league_joker(('eeee1493-0000-0000-0000-0000000000' || p_league)::uuid,
                           ('eeee1493-0000-0000-0000-0000000000' || p_event)::uuid, 'spy')
$$;
grant execute on function six(int), leaders(text, text), gus_spies(text, text) to authenticated;

-- Attack 1: Gus's league « Piège » on e3 with Vic and two accomplices, Hana and Ivan, whose
-- podiums Gus knows (1 2 3, as his own). The old counts minus his and theirs were Vic's podium.
insert into leagues (id, name, owner_id) values
  ('eeee1493-0000-0000-0000-0000000000a3', 'Piège', 'eeee1493-0000-0000-0000-000000000007'),
  ('eeee1493-0000-0000-0000-0000000000a4', 'Tous', 'eeee1493-0000-0000-0000-000000000007'),
  ('eeee1493-0000-0000-0000-0000000000a5', 'Sans Vic', 'eeee1493-0000-0000-0000-000000000007');
insert into league_members (league_id, user_id)
select ('eeee1493-0000-0000-0000-0000000000' || m.league)::uuid,
       ('eeee1493-0000-0000-0000-0000000000' || m.member)::uuid
from (values ('a3', '07'), ('a3', '08'), ('a3', '09'), ('a3', '0b'),
             ('a4', '07'), ('a4', '08'), ('a4', '09'), ('a4', '0a'), ('a4', '0b'),
             ('a5', '07'), ('a5', '08'), ('a5', '09'), ('a5', '0a')) as m(league, member)
on conflict do nothing;
insert into league_competitions (league_id, competition_id)
select l, c.id from competitions c,
     unnest(array['eeee1493-0000-0000-0000-0000000000a3', 'eeee1493-0000-0000-0000-0000000000a4',
                  'eeee1493-0000-0000-0000-0000000000a5']::uuid[]) l
where c.slug = 'ultimate-championship-2026'
on conflict do nothing;
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('eeee1493-0000-0000-0000-000000000007', 'eeee1493-0000-0000-0000-0000000000e3', six(1), six(2), six(3)),
  ('eeee1493-0000-0000-0000-000000000008', 'eeee1493-0000-0000-0000-0000000000e3', six(1), six(2), six(3)),
  ('eeee1493-0000-0000-0000-000000000009', 'eeee1493-0000-0000-0000-0000000000e3', six(1), six(2), six(3)),
  ('eeee1493-0000-0000-0000-00000000000b', 'eeee1493-0000-0000-0000-0000000000e3', six(4), six(5), six(6));
-- Attack 2, on e4: « Tous » (Gus, Hana, Ivan, Jo, Vic) and « Sans Vic » (the same without Vic).
-- Hana (1 2 3), Ivan (1 3 2) and Jo (2 1 3) are honest friends; the old counts of « Tous » minus
-- those of « Sans Vic » were Vic's podium.
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('eeee1493-0000-0000-0000-000000000007', 'eeee1493-0000-0000-0000-0000000000e4', six(1), six(2), six(3)),
  ('eeee1493-0000-0000-0000-000000000008', 'eeee1493-0000-0000-0000-0000000000e4', six(1), six(2), six(3)),
  ('eeee1493-0000-0000-0000-000000000009', 'eeee1493-0000-0000-0000-0000000000e4', six(1), six(3), six(2)),
  ('eeee1493-0000-0000-0000-00000000000a', 'eeee1493-0000-0000-0000-0000000000e4', six(2), six(1), six(3)),
  ('eeee1493-0000-0000-0000-00000000000b', 'eeee1493-0000-0000-0000-0000000000e4', six(4), six(5), six(6));
insert into league_predictions (league_id, user_id, event_id)
select ('eeee1493-0000-0000-0000-0000000000' || v.league)::uuid,
       'eeee1493-0000-0000-0000-000000000007',
       ('eeee1493-0000-0000-0000-0000000000' || v.event)::uuid
from (values ('a3', 'e3'), ('a4', 'e4'), ('a5', 'e4')) as v(league, event)
on conflict do nothing;

set local role authenticated;
select act_as('eeee1493-0000-0000-0000-000000000007');
select lives_ok($$select gus_spies('a3', 'e3')$$,
                'attack 1: with two accomplices and the victim, the threshold of 3 lets the spy go');
select results_eq('select * from leaders(''a3'', ''e3'')',
                  $$values (1::smallint, six(1)), (2::smallint, six(2)), (3::smallint, six(3))$$,
                  'attack 1: the spy shows the podium Gus already knew, nothing more');
select ok(not exists (select 1 from leaders('a3', 'e3') t where t.athlete in (six(4), six(5), six(6))),
          'attack 1: no pick of the victim comes back');

select lives_ok($$select gus_spies('a4', 'e4')$$, 'attack 2: the spy is played in the league with Vic');
select lives_ok($$select gus_spies('a5', 'e4')$$, 'attack 2: then in the same league without Vic');
select results_eq('select * from leaders(''a4'', ''e4'')', 'select * from leaders(''a5'', ''e4'')',
                  'attack 2: both leagues show the same trend, so their difference gives nothing');
select ok(not exists (select 1 from leaders('a4', 'e4') t where t.athlete in (six(4), six(5), six(6))),
          'attack 2: no pick of the victim comes back');

select * from finish();
rollback;
