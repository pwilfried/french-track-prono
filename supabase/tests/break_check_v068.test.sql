-- pgTAP: the attacks of the v0.68 break check (#2347) that the database pushes back, beyond those
-- already replayed in the pentathlon_*, national_* and championship_home files. No function of the
-- championship games is open to a visitor, nor an internal one to a player; the lock holds to the
-- second; the real rules (15 athletes, 5 per gender) hold against direct calls; nothing tells the
-- picks of a league mate before the lock, nor after leaving the league; a deleted account leaves
-- both rankings; the admin's settings with holes are refused.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(34);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('e2347000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.c(p_code text) returns uuid language sql immutable as $$
  select md5('casse68-' || p_code)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'session_id', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.u(int) to authenticated;
grant execute on function pg_temp.c(text) to authenticated;
grant execute on function pg_temp.act_as(int) to authenticated;

-- 1 Ana, 2 Bob: league mates; 3 Cleo: in no league; 4 the admin.
insert into auth.users (id, email)
select pg_temp.u(n), 'casse68-' || n || '@example.test' from generate_series(1, 4) n;
-- A live session, asked by delete_my_account() (#2381).
insert into auth.sessions (id, user_id) values (pg_temp.u(2), pg_temp.u(2));
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), (array['Ana', 'Bob', 'Cleo', 'Arbitre'])[n] || ' Casse68', now(), n = 4
from generate_series(1, 4) n;
insert into leagues (id, name, owner_id) values (pg_temp.c('league'), 'Ligue Casse68', pg_temp.u(1));
insert into league_members (league_id, user_id, role) values
  (pg_temp.c('league'), pg_temp.u(1), 'owner'), (pg_temp.c('league'), pg_temp.u(2), 'member');

-- Three championships: open for long, locked at this very second, still to set.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(s), 'casse68-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69
from unnest(array['open', 'now', 'empty']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
select pg_temp.c(s), 'casse68-100m-' || s, '100 m', 'F', at, at, 'final'
from (values ('open', now() + interval '1 second'), ('now', now())) e(s, at);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.c(g || n), 'casse68-' || lower(g) || n, 'Casse68 ' || g || n, 'FRA', g
from unnest(array['F', 'M']) g, generate_series(1, 11) n;

insert into pentathlons (competition_id, opens_on)
select pg_temp.c(s), current_date - 2 from unnest(array['open', 'now']) s;
insert into bonus_questions (id, competition_id, position, label, answer_type, points)
select pg_temp.c(s || n), pg_temp.c(s), n, 'Question ' || n, 'yes_no', 1000
from unnest(array['open', 'now']) s, generate_series(1, 5) n;
update pentathlons set published_at = now() where competition_id in (pg_temp.c('open'), pg_temp.c('now'));
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select pg_temp.c(s), current_date - 9, at, 15, 5, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}', now()
from (values ('open', now() + interval '30 days'), ('now', now())) g(s, at);
-- What each player left before the lock.
insert into national_team_picks (competition_id, user_id, athlete_id) values
  (pg_temp.c('now'), pg_temp.u(1), pg_temp.c('F1')), (pg_temp.c('now'), pg_temp.u(2), pg_temp.c('M1')),
  (pg_temp.c('now'), pg_temp.u(3), pg_temp.c('M2')), (pg_temp.c('open'), pg_temp.u(2), pg_temp.c('M1'));
insert into bonus_answers (question_id, user_id, answer)
select pg_temp.c('now1'), pg_temp.u(n), 'yes' from generate_series(1, 2) n;

-- Rights: every function of the two games, not only those a test already names.
create temp table game_functions as
select p.oid, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'private')
  and p.proname ~ '(pentathlon|national_team|national_selection|championship_games|french_athletes)';
select cmp_ok((select count(*)::int from game_functions), '>=', 30, 'the functions of the games are found');
select is((select array_agg(proname::text) from game_functions
           where has_function_privilege('anon', oid, 'execute')), null,
  'a visitor calls none of them');
select is((select array_agg(proname::text) from game_functions
           where nspname = 'private' and has_function_privilege('authenticated', oid, 'execute')), null,
  'a player calls none of the internal ones');
select is((select array_agg(t || ' ' || p) from
    unnest(array['pentathlons', 'bonus_questions', 'bonus_answers', 'national_team_games',
                 'national_team_picks', 'national_team_selections', 'national_team_selected']) t,
    unnest(array['insert', 'update', 'delete', 'truncate']) p,
    unnest(array['anon', 'authenticated']) r where has_table_privilege(r, t, p)), null,
  'nobody writes their tables directly');

set local role authenticated;
select pg_temp.act_as(1);

-- The lock, to the second.
select lives_ok($$select answer_pentathlon(pg_temp.c('open1'), 'yes')$$,
  'an answer passes one second before the first event');
select throws_ok($$select answer_pentathlon(pg_temp.c('now1'), 'no')$$, 'FT109', null,
  'not at the very second it starts');
select throws_ok($$select set_national_team_pick('casse68-now', pg_temp.c('F2'), true)$$, 'FT119', null,
  'no pick at the very second of the lock');
select throws_ok($$select set_national_team_pick('casse68-now', pg_temp.c('F1'), false)$$, 'FT119', null,
  'nor an athlete taken out');
select throws_ok($$delete from national_team_picks$$, '42501', null, 'not even directly');

-- The real rules: 15 athletes, 5 per gender at least.
select lives_ok($$select set_national_team_pick('casse68-open', pg_temp.c('F' || n), true)
  from generate_series(1, 10) n$$, 'ten women are picked');
select throws_ok($$select set_national_team_pick('casse68-open', pg_temp.c('F11'), true)$$, 'FT122', null,
  'an eleventh would leave four places to the men');
select lives_ok($$select set_national_team_pick('casse68-open', pg_temp.c('M' || n), true)
  from generate_series(1, 5) n$$, 'then five men');
select throws_ok($$select set_national_team_pick('casse68-open', pg_temp.c('M6'), true)$$, 'FT121', null,
  'a sixteenth athlete is refused');
select lives_ok($$select set_national_team_pick('casse68-open', pg_temp.c('M5'), true)$$,
  'the same athlete again is no error');
select is(jsonb_array_length(my_national_team('casse68-open') -> 'picks'), 15, 'nor a second place');
select throws_ok($$select set_national_team_pick('casse68-open', pg_temp.c('M5'), null)$$, '22023', null,
  'neither picking nor taking out is refused');

-- Before the lock, nothing of the others, by any way.
select is(national_team_of('casse68-open', pg_temp.c('league'), pg_temp.u(2)), null,
  'the team of a league mate is not told before the lock');
select is((select count(*) from national_team_ranking('casse68-open', pg_temp.c('league'))), 0::bigint,
  'nor who plays in the league');
select is((select count(*) from national_team_leagues('casse68-open')), 0::bigint, 'nor how many');
select is(my_national_team('casse68-open') -> 'announcement', 'null'::jsonb, 'nor any share');
select ok(national_team_athletes('casse68-open')::text !~* '(birth|pick|percent|count)',
  'the list of athletes gives neither a birth date nor a number of picks');

-- After the lock, a league mate only.
select is(national_team_of('casse68-now', pg_temp.c('league'), pg_temp.u(2)) #>> '{picks,0,name}',
  'Casse68 M1', 'once locked, a league mate is read');
select is(national_team_of('casse68-now', pg_temp.c('league'), pg_temp.u(3)), null,
  'a player of no common league is not, through a league of one''s own');
select pg_temp.act_as(3);
select throws_ok($$select national_team_of('casse68-now', pg_temp.c('league'), pg_temp.u(1))$$, '42501',
  null, 'a stranger to the league reads no team of it');
select throws_ok($$select * from national_team_ranking('casse68-now', pg_temp.c('league'))$$, '42501',
  null, 'nor its ranking');
reset role;
delete from league_members where user_id = pg_temp.u(2);
set local role authenticated;
select pg_temp.act_as(2);
select throws_ok($$select national_team_of('casse68-now', pg_temp.c('league'), pg_temp.u(1))$$, '42501',
  null, 'a player who left the league no longer does');
select pg_temp.act_as(1);
select is(national_team_of('casse68-now', pg_temp.c('league'), pg_temp.u(2)), null,
  'and their team is no longer read there');

-- Settings with holes, sent without the form.
select pg_temp.act_as(4);
select throws_ok($$select admin_save_national_team('casse68-empty', current_date, now() + interval '9 days',
  null, 5, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}')$$, '23502', null, 'a team without a size is refused');
create function pg_temp.save(p_change jsonb) returns void language sql as $$
  select admin_save_pentathlon('casse68-empty', current_date, (select jsonb_agg(
    '{"label": "Question", "answer_type": "yes_no", "points": 10}'::jsonb
      || case when n = 5 then p_change else '{}' end) from generate_series(1, 5) n))
$$;
grant execute on function pg_temp.save(jsonb) to authenticated;
select throws_ok($$select pg_temp.save('{"label": null}')$$, '23502', null,
  'a question without a text is refused');
select throws_ok($$select pg_temp.save('{"points": null}')$$, '23502', null, 'nor without points');
select throws_ok($$select pg_temp.save('{"answer_type": "choice", "choices": [null, "a", "b"]}')$$,
  'FT105', null, 'an empty choice is refused');

-- An account deleted by its player leaves both games.
select pg_temp.act_as(2);
select lives_ok($$select delete_my_account()$$, 'a player who played both games deletes their account');
reset role;
select is((select count(*) from national_team_picks where user_id = pg_temp.u(2))
          + (select count(*) from bonus_answers where user_id = pg_temp.u(2)), 0::bigint,
  'neither a pick nor an answer is left');
select ok(not exists (select 1 from private.national_team_totals(pg_temp.c('now')) where user_id = pg_temp.u(2))
          and not exists (select 1 from private.pentathlon_totals(pg_temp.c('now')) where user_id = pg_temp.u(2)),
  'they are in neither ranking');

select * from finish();
rollback;
