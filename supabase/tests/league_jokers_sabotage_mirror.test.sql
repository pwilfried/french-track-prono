-- pgTAP: « Sabotage » and « Miroir » (#1247). A sabotage aims at another member present; a member
-- takes one per event, the first put down, the next ones miss and go back to the hand after the
-- lock; nobody else sees who sabotaged before the points of the event. The mirror is refused to a
-- member of the top 3 of the league.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('eeee1247-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1247-0000-0000-0000-000000000002', 'bob@example.test'),
  ('eeee1247-0000-0000-0000-000000000003', 'cleo@example.test'),
  ('eeee1247-0000-0000-0000-000000000004', 'dan@example.test'),
  ('eeee1247-0000-0000-0000-000000000005', 'eve@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('eeee1247-0000-0000-0000-000000000001', 'Anna', now()),
  ('eeee1247-0000-0000-0000-000000000002', 'Bob', now()),
  ('eeee1247-0000-0000-0000-000000000003', 'Cleo', now()),
  ('eeee1247-0000-0000-0000-000000000004', 'Dan', now()),
  ('eeee1247-0000-0000-0000-000000000005', 'Eve', now());

-- Three open events of the seed competition, everyone's prediction on each.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select v.id::uuid, c.id, v.slug, '100 m', 'F', now() + interval '1 day', now() + interval '1 hour'
from competitions c,
     (values ('eeee1247-0000-0000-0000-0000000000e0', 'test-sabotage-0'),
             ('eeee1247-0000-0000-0000-0000000000e1', 'test-sabotage-1'),
             ('eeee1247-0000-0000-0000-0000000000e2', 'test-sabotage-2')) as v(id, slug)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select e.id, x.athlete_id
from events e, entries x
where e.slug like 'test-sabotage-%' and x.event_id = (select id from events where slug = 'f-100m');
insert into predictions (user_id, event_id, p1, p2, p3)
select u, e.id, a[1], a[2], a[3]
from events e,
     lateral (select array_agg(athlete_id order by athlete_id) a from entries where event_id = e.id) x,
     unnest(array['eeee1247-0000-0000-0000-000000000001', 'eeee1247-0000-0000-0000-000000000002',
                  'eeee1247-0000-0000-0000-000000000003', 'eeee1247-0000-0000-0000-000000000004',
                  'eeee1247-0000-0000-0000-000000000005']::uuid[]) u
where e.slug like 'test-sabotage-%';

-- A league of Anna, Bob, Cleo and Dan (Eve is not in it), every prediction added to it.
insert into leagues (id, name, owner_id) values
  ('eeee1247-0000-0000-0000-0000000000a1', 'Amis', 'eeee1247-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id)
select 'eeee1247-0000-0000-0000-0000000000a1', u
from unnest(array['eeee1247-0000-0000-0000-000000000001', 'eeee1247-0000-0000-0000-000000000002',
                  'eeee1247-0000-0000-0000-000000000003', 'eeee1247-0000-0000-0000-000000000004']::uuid[]) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = 'eeee1247-0000-0000-0000-0000000000a1';
insert into league_competitions (league_id, competition_id)
select 'eeee1247-0000-0000-0000-0000000000a1', c.id
from competitions c where c.slug = 'ultimate-championship-2026';
insert into league_predictions (league_id, user_id, event_id)
select 'eeee1247-0000-0000-0000-0000000000a1', p.user_id, p.event_id
from predictions p join events e on e.id = p.event_id
where e.slug like 'test-sabotage-%' and p.user_id <> 'eeee1247-0000-0000-0000-000000000005';

-- e0 is over: Anna 30, Bob 20, Cleo 10, Dan 0. Dan is the only one outside the top 3.
update events set lock_at = now() - interval '1 day', starts_at = now() - interval '1 day'
where id = 'eeee1247-0000-0000-0000-0000000000e0';
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select v.u::uuid, e.competition_id, e.id, 'prediction', v.pts, 'test'
from events e,
     (values ('eeee1247-0000-0000-0000-000000000001', 30), ('eeee1247-0000-0000-0000-000000000002', 20),
             ('eeee1247-0000-0000-0000-000000000003', 10), ('eeee1247-0000-0000-0000-000000000004', 0))
       as v(u, pts)
where e.id = 'eeee1247-0000-0000-0000-0000000000e0';

create function act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function plays(p_event text, p_kind text, p_target text default null) returns void language sql as $$
  select play_league_joker('eeee1247-0000-0000-0000-0000000000a1',
                           ('eeee1247-0000-0000-0000-0000000000' || p_event)::uuid, p_kind,
                           ('eeee1247-0000-0000-0000-00000000000' || p_target)::uuid)
$$;
create function missed(p_user text, p_event text) returns boolean language sql as $$
  select missed from league_joker_plays_of('eeee1247-0000-0000-0000-0000000000a1')
  where user_id = ('eeee1247-0000-0000-0000-00000000000' || p_user)::uuid
    and event_id = ('eeee1247-0000-0000-0000-0000000000' || p_event)::uuid
$$;
create function sabotages_seen(p_event text) returns int language sql as $$
  select count(*)::int from league_joker_plays
  where kind = 'sabotage' and event_id = ('eeee1247-0000-0000-0000-0000000000' || p_event)::uuid
$$;
grant execute on function act_as(text), plays(text, text, text), missed(text, text),
  sabotages_seen(text) to authenticated;

select ok((select count(*) = 2 from league_jokers
           where league_id = 'eeee1247-0000-0000-0000-0000000000a1' and kind in ('sabotage', 'mirror')),
          'a new league receives the sabotage and the mirror');

set local role authenticated;

-- Anna sabotages: another member present, never herself.
select act_as('eeee1247-0000-0000-0000-000000000001');
select throws_ok($$select plays('e1', 'sabotage')$$, 'FT048', null, 'a sabotage needs a target');
select throws_ok($$select plays('e1', 'sabotage', '1')$$, 'FT048', null, 'nobody sabotages themself');
select throws_ok($$select plays('e1', 'sabotage', '5')$$, 'FT048', null,
                 'the target is a member of the league');
select throws_ok($$select plays('e1', 'double', '2')$$, 'FT048', null,
                 'only a sabotage has a target');
select lives_ok($$select plays('e1', 'sabotage', '2')$$, 'Anna sabotages Bob');
select throws_ok($$select plays('e2', 'mirror')$$, 'FT049', null,
                 'the mirror is refused to a member of the top 3');

-- Cleo sabotages Bob too, after Anna.
select act_as('eeee1247-0000-0000-0000-000000000003');
select lives_ok($$select plays('e1', 'sabotage', '2')$$, 'Cleo sabotages Bob too');
reset role;
update league_joker_plays set played_at = now() + interval '1 minute'
where user_id = 'eeee1247-0000-0000-0000-000000000003';
set local role authenticated;
select is(missed('3', 'e1'), false, 'before the lock, nothing misses');

-- Dan, outside the top 3, plays the mirror.
select act_as('eeee1247-0000-0000-0000-000000000004');
select lives_ok($$select plays('e2', 'mirror')$$, 'the mirror is played outside the top 3');

-- Bob sees nothing before the lock.
select act_as('eeee1247-0000-0000-0000-000000000002');
select is(sabotages_seen('e1'), 0, 'nobody sees a sabotage before the lock');

-- e1 locks: the second sabotage on Bob missed, and goes back to Cleo's hand.
reset role;
update events set lock_at = now() - interval '1 minute', starts_at = now()
where id = 'eeee1247-0000-0000-0000-0000000000e1';
set local role authenticated;
select act_as('eeee1247-0000-0000-0000-000000000003');
select is(missed('3', 'e1'), true, 'the second sabotage on a member misses');
select lives_ok($$select plays('e2', 'sabotage', '1')$$, 'a missed sabotage is back in the hand');
select act_as('eeee1247-0000-0000-0000-000000000001');
select is(missed('1', 'e1'), false, 'the first sabotage put down hits');
select throws_ok($$select plays('e2', 'sabotage', '3')$$, 'FT045', null,
                 'a sabotage that hit is spent');

-- After the lock, who sabotaged stays hidden until the points of the event exist.
select act_as('eeee1247-0000-0000-0000-000000000002');
select is(sabotages_seen('e1'), 0, 'the saboteur is hidden after the lock');
select is((select count(*)::int from league_joker_plays_of('eeee1247-0000-0000-0000-0000000000a1')
           where kind = 'sabotage'), 0, 'the list of the plays hides it too');
reset role;
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select 'eeee1247-0000-0000-0000-000000000002', e.competition_id, e.id, 'prediction', 42, 'test'
from events e where e.id = 'eeee1247-0000-0000-0000-0000000000e1';
set local role authenticated;
select act_as('eeee1247-0000-0000-0000-000000000002');
select is(sabotages_seen('e1'), 2, 'the sabotages are told once the points exist');

-- Eve, outside the league, sees nothing.
select act_as('eeee1247-0000-0000-0000-000000000005');
select is((select count(*)::int from league_joker_plays_of('eeee1247-0000-0000-0000-0000000000a1')), 0,
          'a player outside the league sees no joker');

select * from finish();
rollback;
