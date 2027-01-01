-- pgTAP: « Ma sélection » at the championship (#2344). The points of the individual finals follow the
-- results as they are; the ranking of a league and the team of a member are for its members only,
-- checked by a direct call; a blocked or deleted player is not ranked; ties share the place; the
-- general ranking and the leagues do not move.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(79);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('7f440000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.a(p_code text) returns uuid language sql immutable as $$
  select md5('rank-' || p_code)::uuid
$$;
-- 1: the friends; 2: a league of Gus and Fay, where Ana is not.
create function pg_temp.l(n int) returns uuid language sql immutable as $$
  select ('7f441000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.sign_in(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.u(int) to anon, authenticated;
grant execute on function pg_temp.a(text) to anon, authenticated;
grant execute on function pg_temp.l(int) to anon, authenticated;
grant execute on function pg_temp.sign_in(int) to anon, authenticated;

-- 1 admin; 2 Ana; 3 Bob; 4 Cleo, blocked; 5 Dan, no pick; 6 Eve, deleted; 7 Fay; 8 Gus.
insert into auth.users (id, email)
select pg_temp.u(n), 'rank-' || n || '@example.test' from generate_series(1, 8) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n),
       (array['Arbitre', 'Ana', 'Bob', 'Cleo', 'Dan', 'Eve', 'Fay', 'Gus'])[n] || ' Rang', now(), n = 1
from generate_series(1, 8) n;

insert into competitions (slug, name, starts_on, ends_on)
select 'rank-' || s, 'Mondiaux ' || s, current_date - 5, current_date + 4
from unnest(array['locked', 'open']) s;
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date - 30,
       now() + case slug when 'rank-locked' then interval '-9 days' else interval '1 day' end,
       4, 1, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}', now()
from competitions where slug like 'rank-%';

insert into athletes (id, slug, name, country_code, gender, kind)
select pg_temp.a(c), 'rank-' || c, 'Rang ' || c, n, g, k::athlete_kind
from (values ('ada', 'FRA', 'F', 'athlete'), ('bea', 'FRA', 'F', 'athlete'),
             ('tom', 'FRA', 'M', 'athlete'), ('max', 'FRA', 'M', 'athlete'),
             ('usa', 'USA', 'F', 'athlete'), ('relay', 'FRA', 'F', 'team')) x(c, n, g, k);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at, round)
select pg_temp.a(e), c.id, 'rank-' || e || '-' || c.slug, d, 'F', now() - interval '1 day',
       now() - interval '1 day', r
from competitions c, (values ('100', '100 m', 'final'), ('200', '200 m', 'final'),
                             ('heat', '100 m', 'series'), ('4x100', 'Relais 4x100 m', 'final')) x(e, d, r)
where c.slug = 'rank-locked';
insert into entries (event_id, athlete_id)
select pg_temp.a(e), pg_temp.a(c) from unnest(array['100', '200', 'heat', '4x100']) e,
  unnest(array['ada', 'bea', 'tom', 'max', 'usa', 'relay']) c;

-- Ana: ada, tom. Bob: bea, tom. Fay: max. Gus: ada, bea, max. Cleo (blocked) and Eve: everyone.
insert into national_team_picks (competition_id, user_id, athlete_id)
select c.id, pg_temp.u(p.n), pg_temp.a(p.who)
from competitions c,
     (values (2, 'ada'), (2, 'tom'), (3, 'bea'), (3, 'tom'), (7, 'max'),
             (8, 'ada'), (8, 'bea'), (8, 'max'),
             (4, 'ada'), (4, 'bea'), (4, 'tom'), (4, 'max'),
             (6, 'ada'), (6, 'bea'), (6, 'tom'), (6, 'max')) p(n, who)
where c.slug like 'rank-%';
update profiles set blocked_at = now() where id = pg_temp.u(4);

insert into leagues (id, name, owner_id) values
  (pg_temp.l(1), 'Les Amis Rang', pg_temp.u(2)), (pg_temp.l(2), 'Autres Rang', pg_temp.u(8));
insert into league_members (league_id, user_id, role) values
  (pg_temp.l(1), pg_temp.u(2), 'owner'), (pg_temp.l(1), pg_temp.u(3), 'member'),
  (pg_temp.l(1), pg_temp.u(4), 'member'), (pg_temp.l(1), pg_temp.u(5), 'member'),
  (pg_temp.l(1), pg_temp.u(7), 'member'),
  (pg_temp.l(2), pg_temp.u(8), 'owner'), (pg_temp.l(2), pg_temp.u(7), 'member');
insert into league_competitions (league_id, competition_id)
select pg_temp.l(1), id from competitions where slug = 'rank-locked';
insert into score_events (user_id, event_id, competition_id, points, detail, source, reason)
select pg_temp.u(3), pg_temp.a('100'), id, 7, '{"reasons": []}', 'prediction', 'prediction'
from competitions where slug = 'rank-locked';
create function pg_temp.rankings() returns jsonb language sql stable security definer as $$
  select jsonb_build_object(
    'general', (select jsonb_agg(to_jsonb(r)) from public.ranking_page(array['rank-locked']) r),
    'league', (select jsonb_agg(to_jsonb(r) order by r.user_id)
               from private.league_season_points(pg_temp.l(1), public.season_of(current_date + 4)) r),
    'lines', (select count(*) from public.score_events))
$$;
create temp table before_finals as select pg_temp.rankings() as rankings;
select ok((select rankings #>> '{general,0,points}' = '7' and rankings #> '{league,1}' is not null
           from before_finals), 'a general ranking and a league are there to compare');

-- « pseudo rank points » of each line.
create function pg_temp.lines(p_league uuid default null) returns text[] language sql stable as $$
  select array_agg(split_part(r.pseudo, ' ', 1) || ' ' || r.rank || ' ' || r.points order by r.line_no)
  from national_team_ranking('rank-locked', p_league) r
$$;
grant execute on function pg_temp.lines(uuid) to authenticated;

-- Rights.
select ok(not has_function_privilege('anon', f, 'execute'), 'a visitor does not call ' || f)
from unnest(array['national_team_ranking(text, uuid, int, int)', 'national_team_leagues(text)',
                  'national_team_of(text, uuid, uuid)', 'my_national_team(text)']) f;
select ok(not has_function_privilege('authenticated', 'private.' || f, 'execute'),
  'a player does not call ' || f)
from unnest(array['national_team_finals(uuid)', 'national_team_totals(uuid)',
                  'national_team_winners(uuid)', 'ranked_national_team(text)',
                  'league_exclusions(uuid)']) f;

set local role authenticated;

-- Before the lock, even with everything else in place.
select pg_temp.sign_in(2);
select is((select count(*) from national_team_ranking('rank-open')), 0::bigint,
  'who picked is not told before the lock');
select is((select count(*) from national_team_leagues('rank-open')), 0::bigint, 'nor in a league');
select is(national_team_of('rank-open', pg_temp.l(1), pg_temp.u(3)), null,
  'the team of a league mate is not read before the lock');

-- Locked: the teams are read, there is nothing to rank yet.
select is((select count(*) from national_team_ranking('rank-locked')), 0::bigint,
  'no ranking before a first point');
select is((select count(*) from national_team_leagues('rank-locked')), 0::bigint, 'so no menu');
select is(my_national_team('rank-locked') -> 'finals', '[]'::jsonb, 'no French finalist yet');

-- A relay and a heat give nothing.
reset role;
insert into event_performances (event_id, athlete_id, place, mark) values
  (pg_temp.a('4x100'), pg_temp.a('relay'), 1, '42.00'), (pg_temp.a('heat'), pg_temp.a('ada'), 1, '11.00');
set local role authenticated;
select is((select count(*) from national_team_ranking('rank-locked')), 0::bigint,
  'neither a relay nor a heat gives points');

-- The finals: 100 m, bea and tom tied 3rd, usa 1st; 200 m, ada 2nd, bea 8th, max 9th; tom did not finish.
reset role;
insert into event_performances (event_id, athlete_id, status, place, mark) values
  (pg_temp.a('100'), pg_temp.a('usa'), 'ok', 1, '10.80'),
  (pg_temp.a('100'), pg_temp.a('bea'), 'ok', 3, '10.90'),
  (pg_temp.a('100'), pg_temp.a('tom'), 'ok', 3, '10.90'),
  (pg_temp.a('200'), pg_temp.a('ada'), 'ok', 2, '22.00'),
  (pg_temp.a('200'), pg_temp.a('bea'), 'ok', 8, '23.00'),
  (pg_temp.a('200'), pg_temp.a('max'), 'ok', 9, '23.50'),
  (pg_temp.a('200'), pg_temp.a('tom'), 'dnf', null, null);
delete from auth.users where id = pg_temp.u(6);
set local role authenticated;
-- ada 7, bea 6 + 1, tom 6, max 0.
select is(pg_temp.lines(), array['Gus 1 14', 'Ana 2 13', 'Bob 2 13', 'Fay 4 0'],
  'tied finalists share their points, two events add up, equal players share the place');
select is((select array_agg(k order by k) from (
    select jsonb_object_keys(to_jsonb(r)) k
    from (select * from national_team_ranking('rank-locked') limit 1) r) x),
  array['bib_color', 'bib_number', 'is_me', 'line_no', 'outfit', 'player_id', 'players', 'points', 'pseudo',
        'rank'], 'a line gives no athlete');
select is((select count(player_id) from national_team_ranking('rank-locked')), 0::bigint,
  'the ranking of every player gives no account');
select is((select jsonb_agg(f ->> 'name' order by f ->> 'name') from
             jsonb_array_elements(my_national_team('rank-locked') -> 'finals') f
           where not (f -> 'team')::boolean),
  '["Rang ada", "Rang bea", "Rang bea", "Rang tom"]', 'the summary reads the French finalists only');
select is((my_national_team('rank-locked') ->> 'ends_on')::date, current_date + 4,
  'with the last day of the championship');

-- The real selection adds its points.
reset role;
insert into national_team_selections (competition_id, announced_on)
select id, current_date - 8 from competitions where slug = 'rank-locked';
insert into national_team_selected (competition_id, athlete_id, rare, points)
select c.id, pg_temp.a(x.who), x.points = 3, x.points
from competitions c, (values ('ada', 1), ('max', 3)) x(who, points) where c.slug = 'rank-locked';
set local role authenticated;
select is(pg_temp.lines(), array['Gus 1 18', 'Ana 2 14', 'Bob 3 13', 'Fay 4 3'],
  'the announcement and the finals add up');

-- A page, and the bounds.
select results_eq($$select pseudo from national_team_ranking('rank-locked', null, 0, 1)$$,
  $$values ('Gus Rang'::text), ('Ana Rang')$$, 'a page holds the lines asked, and the reader''s own');
select results_eq($$select pseudo from national_team_ranking('rank-locked', null, 2, 1)$$,
  $$values ('Ana Rang'::text), ('Bob Rang')$$, 'the next one follows');
select is((select count(*) from national_team_ranking('rank-locked', null, -5, 100000)), 4::bigint,
  'absurd bounds are brought back');
select is((select max(players) from national_team_ranking('rank-locked', null, 0, 1)), 4,
  'every player ranked is counted');

-- A league: the places between its members, for them only.
select is(pg_temp.lines(pg_temp.l(1)), array['Ana 1 14', 'Bob 2 13', 'Fay 3 3'],
  'the places are counted between the members of the league');
select is((select player_id from national_team_ranking('rank-locked', pg_temp.l(1)) where rank = 2),
  pg_temp.u(3), 'a line of a league opens the team of its player');
select results_eq($$select name, rank, players from national_team_leagues('rank-locked')$$,
  $$values ('Les Amis Rang'::text, 1, 3)$$, 'the menu holds the reader''s leagues only');
select throws_ok($$select * from national_team_ranking('rank-locked', pg_temp.l(2))$$, '42501', null,
  'the ranking of a league is refused to who is not in it');
select throws_ok($$select * from national_team_ranking('rank-locked', gen_random_uuid())$$, '42501',
  null, 'so is an unknown league');

-- The team of a league mate.
select is((select array_agg(p ->> 'name') from jsonb_array_elements(
             national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(3)) -> 'picks') p),
  array['Rang bea', 'Rang tom'], 'the team of a league mate is read');
select ok(national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(3))::text not like '%birth%',
  'without a birth date');
select throws_ok($$select national_team_of('rank-locked', pg_temp.l(2), pg_temp.u(8))$$, '42501', null,
  'the team of a member of another league is refused');
select throws_ok($$select national_team_of('rank-locked', null, pg_temp.u(3))$$, '42501', null,
  'so is a team without a league');
select is(national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(8)), null,
  'a player who is not in the league is not read through it');
select is(national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(4)), null,
  'nor is a blocked player');
select is(national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(5)), null,
  'nor one who picked nobody');
select is((select count(*) from national_team_picks where user_id <> pg_temp.u(2)), 0::bigint,
  'the table still gives a player their own picks only');

-- Without a pick, blocked, without an account.
select pg_temp.sign_in(5);
select results_eq($$select name, rank, players from national_team_leagues('rank-locked')$$,
  $$values ('Les Amis Rang'::text, null::int, 3)$$, 'a player without a pick has no place');
select is(array_length(pg_temp.lines(), 1), 4, 'and reads the ranking');
select pg_temp.sign_in(4);
select is((select count(*) from national_team_ranking('rank-locked') where is_me), 0::bigint,
  'a blocked player is not ranked, even for themselves');
select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok($$select * from national_team_ranking('rank-locked')$$, '42501', null,
  'nothing without an account');
select throws_ok($$select national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(3))$$, '42501', null,
  'no team either');

-- An excluded cheater (#2504). From a league, or from another season: that ranking only.
reset role;
create function pg_temp.winners() returns jsonb language sql stable as $$
  select t -> 'winners' from jsonb_array_elements(
    admin_trophy_facts(season_of(current_date + 4)) -> 'national_teams') t
  where t ->> 'name' = 'Mondiaux locked'
$$;
grant execute on function pg_temp.winners() to authenticated;
insert into ranking_exclusions (user_id, season, reason)
values (pg_temp.u(8), season_of(current_date + 4) - 1, 'other');
set local role authenticated;
select pg_temp.sign_in(1);
select lives_ok($$select set_config('test.exclusion', admin_exclude_from_ranking(
  array[pg_temp.u(2), pg_temp.u(7)], pg_temp.l(1), season_of(current_date + 4), 'other')::text, true)$$,
  'the admin excludes Ana and Fay from a league');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(8)),
  'neither a league nor another season moves the winner');
select pg_temp.sign_in(7);
select is(pg_temp.lines(pg_temp.l(1)), array['Bob 1 13'], 'they leave its ranking, the next one moves up');
select is(pg_temp.lines(pg_temp.l(2)), array['Gus 1 18', 'Fay 2 3'], 'not the one of another league');
select is(pg_temp.lines(), array['Gus 1 18', 'Ana 2 14', 'Bob 3 13', 'Fay 4 3'],
  'nor the ranking of every player');
select results_eq($$select name, rank, players from national_team_leagues('rank-locked')$$,
  $$values ('Autres Rang'::text, 2, 2), ('Les Amis Rang', null, 1)$$, 'the menu says the same');
select pg_temp.sign_in(1);
select lives_ok($$select admin_undo_action(current_setting('test.exclusion')::uuid)$$,
  'the exclusion from the league is undone');
select pg_temp.sign_in(2);
select is(pg_temp.lines(pg_temp.l(1)), array['Ana 1 14', 'Bob 2 13', 'Fay 3 3'],
  'the ranking of the league is back');

-- From the general ranking: every ranking of the game, and its trophy.
select pg_temp.sign_in(1);
select lives_ok($$select set_config('test.exclusion', admin_exclude_from_ranking(
  array[pg_temp.u(8)], null, season_of(current_date + 4), 'other')::text, true)$$,
  'the admin excludes Gus from the general ranking');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(2)), 'the trophy goes to the next one');
select pg_temp.sign_in(8);
select is(pg_temp.lines(), array['Ana 1 14', 'Bob 2 13', 'Fay 3 3'],
  'the excluded player is not ranked, even for themselves, and the next ones move up');
select is(pg_temp.lines(pg_temp.l(2)), array['Fay 1 3'], 'nor in a league');
select results_eq($$select name, rank, players from national_team_leagues('rank-locked')$$,
  $$values ('Autres Rang'::text, null::int, 1)$$, 'nor in the menu');
select is(jsonb_array_length(my_national_team('rank-locked') -> 'picks'), 3, 'they keep their picks');
select pg_temp.sign_in(1);
select lives_ok($$select admin_undo_action(current_setting('test.exclusion')::uuid)$$,
  'the exclusion from the general ranking is undone');
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(8)), 'the winner is back');
select is(pg_temp.lines(), array['Gus 1 18', 'Ana 2 14', 'Bob 3 13', 'Fay 4 3'],
  'and so is the ranking');

-- Fay leaves: she reads nothing of the league any more, and is no longer read in it.
reset role;
update league_memberships set left_at = now()
where league_id = pg_temp.l(1) and user_id = pg_temp.u(7);
set local role authenticated;
select pg_temp.sign_in(7);
select throws_ok($$select * from national_team_ranking('rank-locked', pg_temp.l(1))$$, '42501', null,
  'who left a league no longer reads its ranking');
select pg_temp.sign_in(2);
select is(pg_temp.lines(pg_temp.l(1)), array['Ana 1 14', 'Bob 2 13'], 'nor is ranked in it');
select is(national_team_of('rank-locked', pg_temp.l(1), pg_temp.u(7)), null, 'nor read in it');

-- A corrected result moves everything: bea wins the 200 m, ada is disqualified.
select pg_temp.sign_in(1);
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(8)), 'the first is the winner');
select lives_ok($$select admin_set_performances(pg_temp.a('200'), jsonb_build_array(
  jsonb_build_object('athlete_id', pg_temp.a('bea'), 'place', 1, 'mark', '21.90'),
  jsonb_build_object('athlete_id', pg_temp.a('ada'), 'status', 'dq')))$$, 'a result is corrected');
-- ada 1, bea 6 + 8, tom 6, max 3.
select pg_temp.sign_in(2);
select is(pg_temp.lines(), array['Bob 1 20', 'Gus 2 18', 'Ana 3 7', 'Fay 4 3'],
  'the ranking follows the correction');
select pg_temp.sign_in(1);
select is(pg_temp.winners(), jsonb_build_array(pg_temp.u(3)), 'and so does the winner');

-- The championship moves to the next season (#2364): its game follows it, once, the picks closed.
create function pg_temp.seasons_won() returns int[] language sql stable as $$
  select array_agg(s - season_of(current_date + 4) order by s)
  from generate_series(season_of(current_date + 4) - 1, season_of(current_date + 4) + 2) s
  where exists (select 1 from jsonb_array_elements(admin_trophy_facts(s) -> 'national_teams') t
                where t ->> 'name' = 'Mondiaux locked')
$$;
grant execute on function pg_temp.seasons_won() to authenticated;
select is(pg_temp.seasons_won(), '{0}'::int[], 'the trophy is won in one season only');
reset role;
update competitions set ends_on = ends_on + interval '1 year' where slug = 'rank-locked';
set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.seasons_won(), '{1}'::int[],
  'put off to the next season, it is won there, and no longer in the first one');
select pg_temp.sign_in(2);
select is(pg_temp.lines(), array['Bob 1 20', 'Gus 2 18', 'Ana 3 7', 'Fay 4 3'],
  'the ranking keeps the same points');
select throws_ok($$select set_national_team_pick('rank-locked', pg_temp.a('bea'), true)$$, 'FT119', null,
  'the change of season does not open the picks again');
reset role;
update competitions set ends_on = ends_on - interval '1 year' where slug = 'rank-locked';
set local role authenticated;
select pg_temp.sign_in(1);
select is(pg_temp.seasons_won(), '{0}'::int[], 'and it comes back with the championship');

-- The trophy.
create function pg_temp.trophy() returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('user_id', pg_temp.u(3), 'kind', 'national_team',
    'metal', 'gold', 'league_id', (select id from competitions where slug = 'rank-locked'),
    'league_name', 'Mondiaux locked', 'animal', 'lievre'))
$$;
grant execute on function pg_temp.trophy() to authenticated;
select lives_ok($$select admin_replace_trophies(season_of(current_date + 4), pg_temp.trophy(), '[]',
  pg_temp.trophy())$$, 'the trophy is stored and announced');
select is((select count(*) from admin_trophy_roll(season_of(current_date + 4))
           where kind = 'national_team'), 1::bigint, 'the roll shows it');
select is((select count(*) from admin_trophy_leagues(season_of(current_date + 4))
           where league_name = 'Mondiaux locked'), 0::bigint,
  'a championship is not a league of the filter');

reset role;
select is((select r - 'general' - 'lines' from pg_temp.rankings() r),
          (select rankings - 'general' - 'lines' from before_finals), 'the league did not move');
select is((select r -> 'general' from pg_temp.rankings() r), (select rankings -> 'general' from before_finals),
  'nor the general ranking');

select * from finish();
rollback;
