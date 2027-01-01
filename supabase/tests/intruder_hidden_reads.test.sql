-- pgTAP: issue #2362 (v0.78 attack tests, « Intrus : lire ce qui doit rester caché »). Replays, at
-- the lowest level (straight on the database, no screen), the reads a private prediction league
-- must deny to an outsider: a former member who left, a member the creator removed,
-- and a stranger. Also: the consensus before the lock, and a league-mate's express team before the
-- lock. Every attack here is repulsed, and a member who stayed reads it all, so a zero is a refusal (the map, #2361, says these reads
-- had no test « après coup » for #2362).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(36);

-- Owner, a member who stays, a member who leaves, a member the creator removes, a stranger.
insert into auth.users (id, email) values
  ('23620000-0000-0000-0000-000000000001', 'owner-intruder@example.test'),
  ('23620000-0000-0000-0000-000000000002', 'stayer-intruder@example.test'),
  ('23620000-0000-0000-0000-000000000003', 'leaver-intruder@example.test'),
  ('23620000-0000-0000-0000-000000000004', 'removed-intruder@example.test'),
  ('23620000-0000-0000-0000-000000000005', 'stranger-intruder@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('23620000-0000-0000-0000-000000000001', 'Chef Intrus', now()),
  ('23620000-0000-0000-0000-000000000002', 'Fidele Intrus', now()),
  ('23620000-0000-0000-0000-000000000003', 'Partant Intrus', now()),
  ('23620000-0000-0000-0000-000000000004', 'Retire Intrus', now()),
  ('23620000-0000-0000-0000-000000000005', 'Curieux Intrus', now());

-- A coming competition with one locked final and one still open, plus a published express evening.
insert into competitions (id, slug, name, starts_on, ends_on)
values ('23620000-0000-0000-0000-0000000000c1', 'intruder-comp', 'Intrus', current_date, current_date + 2);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('23620000-0000-0000-0000-0000000000e1', '23620000-0000-0000-0000-0000000000c1', 'intruder-locked',
   '100 m', 'M', now() - interval '1 hour', now() - interval '1 hour'),
  ('23620000-0000-0000-0000-0000000000e2', '23620000-0000-0000-0000-0000000000c1', 'intruder-open',
   '200 m', 'M', now() + interval '2 days', now() + interval '2 days');
insert into express_evenings (id, competition_id, budget, event_count, lock_at, published_at)
values ('23620000-0000-0000-0000-0000000000b1', '23620000-0000-0000-0000-0000000000c1', 20, 3,
        now() + interval '2 days', now());

create function pg_temp.act(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.act(text) to authenticated;

create temp table lg (league uuid, code text);
grant all on lg to authenticated;

set local role authenticated;
select pg_temp.act('23620000-0000-0000-0000-000000000001');
insert into lg select league_id, invite_code from create_league('Ligue Intrus', array['intruder-comp']);
select pg_temp.act('23620000-0000-0000-0000-000000000002');
select join_league((select code from lg));
select pg_temp.act('23620000-0000-0000-0000-000000000003');
select join_league((select code from lg));
select pg_temp.act('23620000-0000-0000-0000-000000000004');
select join_league((select code from lg));

-- The owner holds a secret: a league moment with a reaction, a trophy, and an express team for the
-- member who stays. Written server-side so the test is about the reads, not the writes.
reset role;
insert into league_moments (league_id, key, kind, user_id, data, happened_at)
values ((select league from lg), 'intruder-moment', 'perfect_podium',
        '23620000-0000-0000-0000-000000000001', '{}', now());
insert into moment_reactions (league_id, moment_key, user_id, kind, code)
values ((select league from lg), 'intruder-moment', '23620000-0000-0000-0000-000000000001',
        'emoji', 'clap');
insert into trophies (user_id, season, kind, metal, league_id, league_name)
values ('23620000-0000-0000-0000-000000000001', 2026, 'league', 'gold', (select league from lg),
        'Ligue Intrus');
insert into league_predictions (league_id, user_id, event_id)
values ((select league from lg), '23620000-0000-0000-0000-000000000001',
        '23620000-0000-0000-0000-0000000000e1');
insert into express_teams (evening_id, user_id, spent)
values ('23620000-0000-0000-0000-0000000000b1', '23620000-0000-0000-0000-000000000002', 10);
set local role authenticated;

-- The leaver leaves; the creator removes the fourth member.
select pg_temp.act('23620000-0000-0000-0000-000000000003');
select leave_league((select league from lg));
select pg_temp.act('23620000-0000-0000-0000-000000000001');
select remove_league_member((select league from lg), '23620000-0000-0000-0000-000000000004');

-- A helper that reads, as p_user, every private read of the league and returns one summary row.
create function pg_temp.reads(p_user text)
returns table(feed bigint, feed_reactions bigint, moments bigint, reactions bigint,
              predictions bigint, trophies bigint, member boolean, shares boolean)
language sql as $$
  select (select count(*) from league_feed((select league from lg))),
         (select count(*) from league_feed_reactions((select league from lg))),
         (select count(*) from league_moments where league_id = (select league from lg)),
         (select count(*) from moment_reactions where league_id = (select league from lg)),
         (select count(*) from league_predictions where league_id = (select league from lg)),
         (select count(*) from trophies where user_id = '23620000-0000-0000-0000-000000000001'),
         is_league_member((select league from lg)),
         shares_a_league('23620000-0000-0000-0000-000000000001')
  from (select set_config('request.jwt.claims',
          json_build_object('sub', p_user, 'role', 'authenticated', 'aal', 'aal2')::text, true)) s
$$;
grant execute on function pg_temp.reads(text) to authenticated;

-- 1-8: the stranger reads nothing of the league and does not count as a member or a league-mate.
select is((select feed from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no league feed');
select is((select feed_reactions from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no feed reactions');
select is((select moments from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no league moment');
select is((select reactions from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no moment reaction');
select is((select predictions from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no league prediction');
select is((select trophies from pg_temp.reads('23620000-0000-0000-0000-000000000005')), 0::bigint,
  'a stranger reads no trophy of a member');
select is((select member from pg_temp.reads('23620000-0000-0000-0000-000000000005')), false,
  'a stranger is not a member');
select is((select shares from pg_temp.reads('23620000-0000-0000-0000-000000000005')), false,
  'a stranger shares no league with a member');

-- 9-16: the member who left keeps nothing once gone.
select is((select feed from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no league feed');
select is((select feed_reactions from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no feed reactions');
select is((select moments from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no league moment');
select is((select reactions from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no moment reaction');
select is((select predictions from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no league prediction');
select is((select trophies from pg_temp.reads('23620000-0000-0000-0000-000000000003')), 0::bigint,
  'a former member reads no trophy of a member');
select is((select member from pg_temp.reads('23620000-0000-0000-0000-000000000003')), false,
  'a former member is no longer a member');
select is((select shares from pg_temp.reads('23620000-0000-0000-0000-000000000003')), false,
  'a former member no longer shares the league');

-- 17-24: the member the creator removed is shut out the same way.
select is((select feed from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no league feed');
select is((select feed_reactions from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no feed reactions');
select is((select moments from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no league moment');
select is((select reactions from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no moment reaction');
select is((select predictions from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no league prediction');
select is((select trophies from pg_temp.reads('23620000-0000-0000-0000-000000000004')), 0::bigint,
  'a removed member reads no trophy of a member');
select is((select member from pg_temp.reads('23620000-0000-0000-0000-000000000004')), false,
  'a removed member is no longer a member');
select is((select shares from pg_temp.reads('23620000-0000-0000-0000-000000000004')), false,
  'a removed member no longer shares the league');

-- 25-32: the control. The member who stayed reads all of it: the zeros above are refusals, not reads
-- that return nothing to anyone.
select cmp_ok((select feed from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the league feed');
select cmp_ok((select feed_reactions from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the feed reactions');
select cmp_ok((select moments from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the league moment');
select cmp_ok((select reactions from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the moment reaction');
select cmp_ok((select predictions from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the league prediction');
select cmp_ok((select trophies from pg_temp.reads('23620000-0000-0000-0000-000000000002')), '>', 0::bigint,
  'a member reads the trophy of a member');
select is((select member from pg_temp.reads('23620000-0000-0000-0000-000000000002')), true,
  'the member who stayed is a member');
select is((select shares from pg_temp.reads('23620000-0000-0000-0000-000000000002')), true,
  'the member who stayed shares the league');

-- 33-34: the consensus is refused before the lock, even to a member.
select pg_temp.act('23620000-0000-0000-0000-000000000002');
select throws_ok(
  $$ select * from event_consensus('23620000-0000-0000-0000-0000000000e2') $$,
  'FT033', null, 'the consensus is refused before the lock');
select lives_ok(
  $$ select * from event_consensus('23620000-0000-0000-0000-0000000000e1', (select league from lg)) $$,
  'the consensus of a locked event is allowed to a member');

-- 35-36: the owner is a league-mate of the stayer, who saved an express team; the owner cannot read
-- that team before the lock.
select pg_temp.act('23620000-0000-0000-0000-000000000001');
select is(private.express_team_visible('23620000-0000-0000-0000-0000000000b1',
                                       '23620000-0000-0000-0000-000000000002'),
  false, 'an express team is not visible to a league-mate before the lock');
select is((select count(*) from express_teams
           where evening_id = '23620000-0000-0000-0000-0000000000b1'
             and user_id = '23620000-0000-0000-0000-000000000002'), 0::bigint,
  'a league-mate reads no express team row before the lock');

select * from finish();
rollback;
