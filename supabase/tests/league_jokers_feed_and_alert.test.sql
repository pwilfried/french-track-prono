-- pgTAP: « Sabotage » and « Miroir » told (#1262). At the lock, the target of a sabotage that hit
-- is told once, without the saboteur's name; nothing for a sabotage that missed. In the feed, the
-- sabotage and the mirror are read by every member, a sabotage that missed by its author only.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(12);

insert into auth.users (id, email) values
  ('eeee1262-0000-0000-0000-000000000001', 'anna@example.test'),
  ('eeee1262-0000-0000-0000-000000000002', 'bob@example.test'),
  ('eeee1262-0000-0000-0000-000000000003', 'cleo@example.test'),
  ('eeee1262-0000-0000-0000-000000000004', 'dan@example.test'),
  ('eeee1262-0000-0000-0000-000000000005', 'eve@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('eeee1262-0000-0000-0000-000000000001', 'Anna', now(), false),
  ('eeee1262-0000-0000-0000-000000000002', 'Bob', now(), false),
  ('eeee1262-0000-0000-0000-000000000003', 'Cleo', now(), false),
  ('eeee1262-0000-0000-0000-000000000004', 'Dan', now(), false),
  ('eeee1262-0000-0000-0000-000000000005', 'Eve', now(), true);

-- An open event of the seed competition, everyone's prediction on it.
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select 'eeee1262-0000-0000-0000-0000000000e1', c.id, 'test-sabotage-told', '100 m', 'F',
       now() + interval '1 day', now() + interval '1 hour'
from competitions c where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select 'eeee1262-0000-0000-0000-0000000000e1', x.athlete_id
from entries x where x.event_id = (select id from events where slug = 'f-100m');
insert into predictions (user_id, event_id, p1, p2, p3)
select u, 'eeee1262-0000-0000-0000-0000000000e1', a[1], a[2], a[3]
from (select array_agg(athlete_id order by athlete_id) a from entries
      where event_id = 'eeee1262-0000-0000-0000-0000000000e1') x,
     unnest(array['eeee1262-0000-0000-0000-000000000001', 'eeee1262-0000-0000-0000-000000000002',
                  'eeee1262-0000-0000-0000-000000000003', 'eeee1262-0000-0000-0000-000000000004']::uuid[]) u;

-- A league of Anna, Bob, Cleo and Dan (Eve, the admin, is not in it).
insert into leagues (id, name, owner_id) values
  ('eeee1262-0000-0000-0000-0000000000a1', 'Amis', 'eeee1262-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id)
select 'eeee1262-0000-0000-0000-0000000000a1', u
from unnest(array['eeee1262-0000-0000-0000-000000000001', 'eeee1262-0000-0000-0000-000000000002',
                  'eeee1262-0000-0000-0000-000000000003', 'eeee1262-0000-0000-0000-000000000004']::uuid[]) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = 'eeee1262-0000-0000-0000-0000000000a1';
insert into league_competitions (league_id, competition_id)
select 'eeee1262-0000-0000-0000-0000000000a1', c.id
from competitions c where c.slug = 'ultimate-championship-2026';
insert into league_predictions (league_id, user_id, event_id)
select 'eeee1262-0000-0000-0000-0000000000a1', p.user_id, p.event_id
from predictions p where p.event_id = 'eeee1262-0000-0000-0000-0000000000e1';

-- Anna sabotages Bob, then Cleo too (her sabotage will miss). Bob has a device, never quiet.
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, played_at) values
  ('eeee1262-0000-0000-0000-0000000000a1', 'eeee1262-0000-0000-0000-000000000001',
   'eeee1262-0000-0000-0000-0000000000e1', 'sabotage', 'eeee1262-0000-0000-0000-000000000002',
   now() - interval '2 hours'),
  ('eeee1262-0000-0000-0000-0000000000a1', 'eeee1262-0000-0000-0000-000000000003',
   'eeee1262-0000-0000-0000-0000000000e1', 'sabotage', 'eeee1262-0000-0000-0000-000000000002',
   now() - interval '1 hour');
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/sabotaged-bob', 'eeee1262-0000-0000-0000-000000000002', 'k', 'a');
insert into reminder_settings (user_id, quiet_from, quiet_to)
values ('eeee1262-0000-0000-0000-000000000002', 0, 0);

create function pg_temp.sabotaged() returns setof jsonb language sql as $$
  select payload from private.reminder_due()
  where user_id = 'eeee1262-0000-0000-0000-000000000002' and kind = 'sabotaged'
$$;

select is((select count(*)::int from pg_temp.sabotaged()), 0, 'nobody is told before the lock');

update events set lock_at = now() - interval '1 minute'
where id = 'eeee1262-0000-0000-0000-0000000000e1';
select is((select count(*)::int from pg_temp.sabotaged()), 1,
          'at the lock, the target is told once, the missed sabotage adds nothing');
select is((select p ->> 'league_name' from pg_temp.sabotaged() p), 'Amis',
          'the notification names the league');
select ok((select p::text not like '%Anna%' and p::text not like '%Cleo%'
                  and p::text not like '%eeee1262-0000-0000-0000-000000000001%'
           from pg_temp.sabotaged() p),
          'the saboteur is never named before the results');
insert into reminder_log (user_id, kind, evening, ref)
select user_id, kind, evening::date, ref from private.reminder_due()
where user_id = 'eeee1262-0000-0000-0000-000000000002' and kind = 'sabotaged';
select is((select count(*)::int from pg_temp.sabotaged()), 0, 'once per league, event and target');
select is((select count(*)::int from private.reminder_due() where kind = 'sabotaged'), 0,
          'nobody else is told: not the saboteurs, not a missed sabotage');

-- The admin reads the targets of the sabotages, then publishes the moments.
create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.act_as(text) to authenticated;
set local role authenticated;
select pg_temp.act_as('eeee1262-0000-0000-0000-000000000005');
select is((select count(*)::int
           from jsonb_array_elements(admin_moment_leagues('ultimate-championship-2026')) l,
                jsonb_array_elements(l -> 'jokers') j
           where l ->> 'id' = 'eeee1262-0000-0000-0000-0000000000a1'
             and j ->> 'target_id' = 'eeee1262-0000-0000-0000-000000000002'
             and j ? 'played_at'), 2,
          'the admin reads each sabotage with its target and when it was put down');
select is(admin_publish_league_moments('eeee1262-0000-0000-0000-0000000000a1', jsonb_build_array(
  jsonb_build_object('key', 'sabotage:e1:anna', 'kind', 'sabotage',
                     'user_id', 'eeee1262-0000-0000-0000-000000000001',
                     'other_user_id', 'eeee1262-0000-0000-0000-000000000002',
                     'event_id', 'eeee1262-0000-0000-0000-0000000000e1',
                     'data', jsonb_build_object('before', 42, 'points', 21)),
  jsonb_build_object('key', 'mirror:e1:dan', 'kind', 'mirror',
                     'user_id', 'eeee1262-0000-0000-0000-000000000004',
                     'other_user_id', 'eeee1262-0000-0000-0000-000000000001',
                     'event_id', 'eeee1262-0000-0000-0000-0000000000e1',
                     'data', jsonb_build_object('leader_points', 21, 'points', 26)),
  jsonb_build_object('key', 'sabotage_missed:e1:cleo', 'kind', 'sabotage_missed',
                     'user_id', 'eeee1262-0000-0000-0000-000000000003',
                     'other_user_id', 'eeee1262-0000-0000-0000-000000000002',
                     'event_id', 'eeee1262-0000-0000-0000-0000000000e1'))), 3,
  'the three moments are published');

-- Bob reads who sabotaged him and the mirror, never Cleo's miss, and cannot react to it.
select pg_temp.act_as('eeee1262-0000-0000-0000-000000000002');
select is((select string_agg(kind || ':' || pseudo || '>' || other_pseudo, ',' order by kind)
           from league_feed('eeee1262-0000-0000-0000-0000000000a1')
           where kind in ('sabotage', 'mirror', 'sabotage_missed')),
          'mirror:Dan>Anna,sabotage:Anna>Bob',
          'every member reads the sabotage and the mirror, with the other player');
select throws_ok($$select add_moment_reaction('eeee1262-0000-0000-0000-0000000000a1',
                                              'sabotage_missed:e1:cleo', 'record')$$,
                 'P0002', null, 'nobody reacts to a sabotage that missed but its author');

-- Cleo reads her miss.
select pg_temp.act_as('eeee1262-0000-0000-0000-000000000003');
select is((select count(*)::int from league_feed('eeee1262-0000-0000-0000-0000000000a1')
           where kind = 'sabotage_missed'), 1, 'the author reads the sabotage that missed');

-- Eve is the admin, outside the league: the feed shows her nothing.
select pg_temp.act_as('eeee1262-0000-0000-0000-000000000005');
select is((select count(*)::int from league_feed('eeee1262-0000-0000-0000-0000000000a1')), 0,
          'a player outside the league reads nothing');

select * from finish();
rollback;
