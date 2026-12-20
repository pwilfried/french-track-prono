-- pgTAP: the general ranking added up in the database, one page at a time (#1854). More than
-- 20 000 score lines give every player the right total and rank (no silent cut); the caller's own
-- line always comes; no line holds a player's id (#1357); the club ranking comes added up too.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(29);

-- Two competitions of their own: 25 events in the first, 1 in the second. 900 fictional players
-- with a line on each event of the first: 22 500 lines, more than the 20 000 cut of before.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('a1a10000-0000-0000-0000-0000000000c1', 'ranking-page-test', 'Test page', current_date - 2,
   current_date),
  ('a1a10000-0000-0000-0000-0000000000c2', 'ranking-page-test-2', 'Test page 2', current_date - 1,
   current_date);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select 'a1a10000-0000-0000-0000-0000000000c1', 'ranking-page-' || e, '100 m', 'F',
       now() - interval '2 days' + e * interval '1 minute',
       now() - interval '2 days' + e * interval '1 minute' - interval '1 hour'
from generate_series(1, 25) e;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('a1a10000-0000-0000-0000-0000000000e2', 'a1a10000-0000-0000-0000-0000000000c2',
   'ranking-page-other', '100 m', 'F', now() - interval '1 day', now() - interval '25 hours');
insert into auth.users (id, email)
select ('a1a10000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'rp' || i || '@example.test'
from generate_series(1, 900) i;
insert into profiles (id, pseudo, age_confirmed_at)
select ('a1a10000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'Rp' || lpad(i::text, 4, '0'),
       now()
from generate_series(1, 900) i;
-- Points spread over 0..7 per event; a perfect podium for Rp0003 on the first event.
insert into score_events (user_id, competition_id, event_id, source, points, reason, detail)
select p.id, e.competition_id, e.id, 'prediction', hashtext(p.pseudo || e.slug) & 7, 'prediction',
       case when p.pseudo = 'Rp0003' and e.slug = 'ranking-page-1'
            then '{"reasons": [{"kind": "perfect_podium"}]}'::jsonb else '{}'::jsonb end
from profiles p
join events e on e.competition_id = 'a1a10000-0000-0000-0000-0000000000c1'
where p.pseudo like 'Rp%';

-- What the ranking must say: the totals and ranks (R9) computed straight from the lines.
create temporary table expected on commit drop as
select p.pseudo, sum(s.points)::int as points,
       (rank() over (order by sum(s.points) desc,
                     count(*) filter (where s.detail -> 'reasons' @> '[{"kind": "perfect_podium"}]') desc))::int as rank
from score_events s join profiles p on p.id = s.user_id
where s.competition_id = 'a1a10000-0000-0000-0000-0000000000c1'
group by p.pseudo;

-- Rights ----------------------------------------------------------------------
select function_privs_are('public', 'ranking_page', array['text[]', 'text[]', 'text', 'integer', 'integer'],
  'anon', array['EXECUTE'], 'a visitor may read the general ranking');
select function_privs_are('public', 'club_ranking', array['text[]', 'integer'],
  'anon', array['EXECUTE'], 'a visitor may read the club ranking');
select ok(
  not has_function_privilege('authenticated', 'private.ranking_totals(text[], text)', 'execute')
  and not has_function_privilege('anon', 'private.ranking_totals(text[], text)', 'execute'),
  'nobody but the ranking functions reads the totals with the players'' ids');
select ok(
  (select bool_and(prosecdef and 'search_path=public, pg_temp' = any(proconfig)) from pg_proc
   where oid in ('public.ranking_page(text[], text[], text, int, int)'::regprocedure,
                 'public.club_ranking(text[], int)'::regprocedure)),
  'the ranking functions are security definer with a fixed search_path');
select ok(
  not exists (select 1 from pg_proc p, unnest(p.proargnames) as a(name)
              where p.oid in ('public.ranking_page(text[], text[], text, int, int)'::regprocedure,
                              'public.club_ranking(text[], int)'::regprocedure)
                and a.name in ('user_id', 'id', 'player_id', 'profile_id')),
  'the ranking functions have no column for a player id');
select is(to_regprocedure('public.public_ranking_lines(text)'), null,
  'the score lines of every player are no longer read one by one');

-- More than 20 000 lines, read by the database owner (the rights are checked above) ------
select is(
  (select count(*)::int from generate_series(0, 899, 100) o,
     lateral ranking_page(array['ranking-page-test'], null, null, o, 100)),
  900, 'every player of more than 20 000 lines is ranked, page after page');
select is_empty(
  $$select pseudo, points, rank from generate_series(0, 899, 100) o,
      lateral ranking_page(array['ranking-page-test'], null, null, o, 100)
    except select pseudo, points, rank from expected$$,
  'every player gets the right total and rank, none is cut');

-- A visitor --------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '', true);

select is(
  (select max(players) from ranking_page(array['ranking-page-test'])), 900,
  'each line says how many players are ranked');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'])), 50,
  'one page of 50 lines by default, never every player');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 0, 100000)), 100,
  'a page holds 100 lines at most');
select is(
  (select array_agg(line_no order by line_no) from ranking_page(array['ranking-page-test'], null, null, 50, 3)),
  array[51, 52, 53], 'a page starts after the offset');
-- Pages out of bounds, called straight through the API (break-check v0.56, #1861).
select is(
  (select array_agg(line_no order by line_no) from ranking_page(array['ranking-page-test'], null, null, -500, 3)),
  array[1, 2, 3], 'a negative offset reads the first page');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 0, -5)), 0,
  'a negative page size reads no line');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 2147483547, 100)), 0,
  'an offset at the edge of the integers reads nothing, without an error');
select is(
  (select bool_or(is_me) from ranking_page(array['ranking-page-test'])), false,
  'a visitor has no line of their own');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 0, 100) as l
   where row_to_json(l)::text like '%a1a10000-0000-0000-0000-%'),
  0, 'no line holds the id of a player');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, 'guepard')), 0,
  'a visitor reads no family ranking');
select is(
  (select count(*)::int from ranking_page(array['no-such-competition'])), 0,
  'nothing for an unknown competition');

reset role;
-- Points in the second competition for the last player only: they climb in the ranking of both.
select set_config('test.last', (select pseudo from expected where pseudo <> 'Rp0007'
                                 order by rank desc, pseudo limit 1), true);
insert into score_events (user_id, competition_id, event_id, source, points, reason)
select (select id from profiles where pseudo = current_setting('test.last')),
       'a1a10000-0000-0000-0000-0000000000c2', 'a1a10000-0000-0000-0000-0000000000e2',
       'prediction', 500, 'prediction';
-- A blocked player stays out of the others' ranking.
update profiles set blocked_at = now() where pseudo = 'Rp0007';

-- A signed-in player far down the ranking ---------------------------------------
select set_config('test.far', (select pseudo from expected where pseudo <> 'Rp0007'
                                order by rank desc, pseudo offset 100 limit 1), true);
select set_config('request.jwt.claims', json_build_object('sub',
  (select id from profiles where pseudo = current_setting('test.far')), 'role', 'authenticated')::text, true);
set local role authenticated;

select is(
  (select pseudo from ranking_page(array['ranking-page-test'], null, null, 0, 10) where is_me),
  current_setting('test.far'), 'the player''s own line comes with the first page, wherever they stand');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 0, 10)
   where line_no > 10 and not is_me) >= 2,
  true, 'their neighbours come with it');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, null, 0, 100)
   where pseudo = 'Rp0007'),
  0, 'a blocked player stays out of the others'' ranking');
select is(
  (select max(players) from ranking_page(array['ranking-page-test'])), 899,
  'a blocked player is not counted');
select is(
  (select pseudo || ' ' || rank from ranking_page(array['ranking-page-test', 'ranking-page-test-2'],
                                                  null, null, 0, 1) where line_no = 1),
  current_setting('test.last') || ' 1', 'the points of every competition given add up');
select is(
  (select change from ranking_page(array['ranking-page-test', 'ranking-page-test-2'],
                                   array['ranking-page-test'], null, 0, 1) where line_no = 1) > 800,
  true, 'the move counts the places won since the ranking of the previous competitions');
select is(
  (select count(*)::int from ranking_page(array['ranking-page-test'], null, 'guepard')), 0,
  'a family ranking holds only the players who agreed');

-- Clubs -------------------------------------------------------------------------
reset role;
insert into clubs (id, name, source, validated) values
  ('a1a10000-0000-0000-0000-0000000000b1', 'Club Page Trois', 'import', true),
  ('a1a10000-0000-0000-0000-0000000000b2', 'Club Page Deux', 'import', true);
update profiles set club_id = 'a1a10000-0000-0000-0000-0000000000b1'
  where pseudo in ('Rp0001', 'Rp0002', current_setting('test.far'));
update profiles set club_id = 'a1a10000-0000-0000-0000-0000000000b2'
  where pseudo in ('Rp0004', 'Rp0005');
select set_config('test.club_average', (select '3 ' || round(avg(points)::numeric, 1) from expected
  where pseudo in ('Rp0001', 'Rp0002', current_setting('test.far'))), true);
set local role authenticated;

select is(
  (select players || ' ' || average from club_ranking(array['ranking-page-test'])
   where club_name = 'Club Page Trois'),
  current_setting('test.club_average'),
  'a club gets the average points of its players');
select is(
  (select count(*)::int from club_ranking(array['ranking-page-test'])
   where club_name = 'Club Page Deux'),
  0, 'a club of two players is not ranked');
select is(
  (select count(*)::int from club_ranking(array['ranking-page-test']) c,
     jsonb_array_elements(c.members) m
   where c.club_name = 'Club Page Trois' and (m ->> 'me')::boolean
     and m ->> 'pseudo' = current_setting('test.far')),
  1, 'the player finds their own line in their club');

select * from finish();
rollback;
