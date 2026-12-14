-- pgTAP: a visitor reads the general ranking (#573) through public_ranking_lines(), never a
-- player's id (#1357), and nothing more.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(16);

-- Two players with points on an event of their own competition (fictional addresses); the second
-- one is blocked.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c0c00000-0000-0000-0000-0000000000c1', 'visitor-ranking-test', 'Test visiteur',
   current_date, current_date + 1);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c0c00000-0000-0000-0000-0000000000e1', 'c0c00000-0000-0000-0000-0000000000c1',
   'visitor-ranking-100m', '100 m', 'F', now() + interval '1 day', now() + interval '23 hours');
insert into auth.users (id, email) values
  ('c0c00000-0000-0000-0000-000000000001', 'visible@example.test'),
  ('c0c00000-0000-0000-0000-000000000002', 'blocked@example.test');
insert into profiles (id, pseudo, age_confirmed_at, blocked_at, bib_number, bib_color) values
  ('c0c00000-0000-0000-0000-000000000001', 'Visible', now(), null, 42, 'red'),
  ('c0c00000-0000-0000-0000-000000000002', 'Bloqué', now(), now(), 7, 'blue');
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select u.id, 'c0c00000-0000-0000-0000-0000000000c1', 'c0c00000-0000-0000-0000-0000000000e1',
       'prediction', 12, 'prediction',
       '{"reasons": [{"kind": "winner"}], "secret": "c0c00000-0000-0000-0000-000000000001"}'
from (values ('c0c00000-0000-0000-0000-000000000001'::uuid),
             ('c0c00000-0000-0000-0000-000000000002'::uuid)) as u(id);

select function_privs_are('public', 'public_ranking_lines', array['text'], 'anon', array['EXECUTE'],
  'a visitor may call public_ranking_lines');
select ok(
  (select prosecdef and 'search_path=public, pg_temp' = any(proconfig) from pg_proc
   where oid = 'public.public_ranking_lines(text)'::regprocedure),
  'public_ranking_lines is security definer with a fixed search_path');
select ok(
  not exists (select 1 from pg_proc p, unnest(p.proargnames) as a(name)
                  where p.oid = 'public.public_ranking_lines(text)'::regprocedure
                    and a.name in ('user_id', 'id', 'player_id')),
  'public_ranking_lines has no column for a player id');

-- A visitor: no identity ----------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '', true);

select throws_ok($$select count(*) from score_events$$, '42501', null,
  'a visitor does not read score_events, which holds the players'' ids');
select throws_ok($$select pseudo from profiles$$, '42501', null,
  'a visitor does not read profiles, which holds the players'' ids');
select throws_ok($$select id from profiles$$, '42501', null,
  'a visitor does not read the id of a profile');

select is(
  (select pseudo || ' ' || bib_number || ' ' || bib_color || ' ' || points
   from public_ranking_lines('visitor-ranking-test')),
  'Visible 42 red 12',
  'a visitor reads the pseudo, the bib and the points of a player');
select is(
  (select count(*) from public_ranking_lines('visitor-ranking-test') where pseudo = 'Bloqué'),
  0::bigint, 'a visitor does not read the score lines of a blocked player');
select is(
  (select detail from public_ranking_lines('visitor-ranking-test')),
  '{"reasons": [{"kind": "winner"}]}'::jsonb,
  'a visitor reads only what the ranking shows of the detail of a line');
select is(
  (select count(*) from public_ranking_lines('visitor-ranking-test') as l
   where row_to_json(l)::text like '%c0c00000-0000-0000-0000-000000000001%'
      or row_to_json(l)::text like '%c0c00000-0000-0000-0000-000000000002%'),
  0::bigint, 'no line holds the id of a player');
select is(
  (select count(*) from public_ranking_lines('no-such-competition')), 0::bigint,
  'a visitor reads nothing for an unknown competition');
select is(
  (select count(*) from public_ranking_lines(repeat('x', 100000))), 0::bigint,
  'a very long competition slug reads nothing');
select throws_ok($$select * from private.is_blocked('c0c00000-0000-0000-0000-000000000002')$$,
  '42501', null, 'a visitor cannot ask whether a player is blocked');
select throws_ok(
  $$insert into score_events (user_id, competition_id, event_id, source, points, reason)
    select 'c0c00000-0000-0000-0000-000000000001', competition_id, id, 'prediction', 28, 'prediction'
    from events limit 1$$,
  '42501', null, 'a visitor cannot write a score line');
-- Refused or touching no row: the owner checks below that nothing changed.
do $$ begin
  update profiles set pseudo = 'Pirate';
exception when insufficient_privilege then null;
end $$;
select is(
  (select count(*) from player_details), 0::bigint,
  'a visitor reads no private detail of a player');

-- Back to the database owner to look at what the visitor changed.
reset role;
select is(
  (select pseudo from profiles where id = 'c0c00000-0000-0000-0000-000000000001'),
  'Visible', 'a visitor cannot change a profile');

select * from finish();
rollback;
