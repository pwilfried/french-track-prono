-- pgTAP: whether a player is blocked is no longer asked through the API (#1357).
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(8);

select hasnt_function('public', 'is_blocked', array['uuid'],
  'is_blocked is not in public, the schema the API serves (/rest/v1/rpc)');
select has_function('private', 'is_blocked', array['uuid'],
  'is_blocked lives in private, out of the API');

-- No function still calls it by name without its schema: it would fail when it runs.
select is_empty(
  $$select p.oid::regprocedure::text from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and p.prosrc ~ '(^|[^.[:alnum:]_])is_blocked\s*\('$$,
  'every function calls private.is_blocked by its schema');

insert into auth.users (id, email) values
  ('b1b10000-0000-0000-0000-000000000001', 'player@example.test'),
  ('b1b10000-0000-0000-0000-000000000002', 'blocked@example.test');
-- Blocked before the season of the points: a finished season keeps a player blocked later (#2380).
insert into profiles (id, pseudo, age_confirmed_at, blocked_at) values
  ('b1b10000-0000-0000-0000-000000000001', 'Joueur', now(), null),
  ('b1b10000-0000-0000-0000-000000000002', 'Bloqué', now(), '2026-01-01');
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select u.id, e.competition_id, e.id, 'prediction', 12, 'prediction'
from (values ('b1b10000-0000-0000-0000-000000000001'::uuid),
             ('b1b10000-0000-0000-0000-000000000002'::uuid)) as u(id),
     (select id, competition_id from events order by starts_at limit 1) as e;

-- A visitor: no identity -----------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '', true);

select throws_ok($$select private.is_blocked('b1b10000-0000-0000-0000-000000000002')$$,
  '42501', null, 'a visitor cannot ask whether a player is blocked');
select is(
  (select count(*) from ranking_page(
     array(select c.slug from competitions c join events e on e.competition_id = c.id
           order by e.starts_at limit 1), null, null, 0, 100) where pseudo = 'Bloqué'),
  0::bigint, 'a blocked player stays out of the ranking a visitor reads (#1357)');

-- A player -------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "b1b10000-0000-0000-0000-000000000001", "role": "authenticated"}', true);

select throws_ok($$select public.is_blocked('b1b10000-0000-0000-0000-000000000002')$$,
  '42883', null, 'a player finds no is_blocked function to call through the API');
select is(
  (select count(*) from score_events where user_id = 'b1b10000-0000-0000-0000-000000000002'),
  0::bigint, 'a blocked player stays out of the ranking another player reads');
select is(
  (select count(*) from score_events where user_id = 'b1b10000-0000-0000-0000-000000000001'),
  1::bigint, 'a player still reads the score lines of a player who is not blocked');

-- What a blocked player is refused is in player_sanctions.test.sql (#2380), the league rankings
-- in player_moderation.test.sql.
reset role;

select * from finish();
rollback;
