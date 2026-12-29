-- pgTAP: a participant leaves a Manager league during the season (#2954), their account deleted or
-- removed by an admin. Their place becomes an empty team, under an id of its own: the head-to-heads
-- already played keep their scores and their championship points, the ones to come score 0 for it.
-- Nothing of the account stays. Rolled back at the end.
begin;
select plan(34);

create function pg_temp.p(n int) returns uuid language sql immutable as $$
  select ('a2954a29-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;
create function pg_temp.c(n int) returns uuid language sql immutable as $$
  select ('c2954000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.l(n int) returns uuid language sql immutable as $$
  select ('12954000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'session_id', pg_temp.p(n), 'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.p(int), pg_temp.c(int), pg_temp.l(int), pg_temp.act_as(int)
  to authenticated;

-- 1 to 4 play, 1 is the creator; 5 is an admin.
insert into auth.users (id, email)
select pg_temp.p(n), 'left-' || n || '@example.test' from generate_series(1, 5) n;
insert into auth.sessions (id, user_id) values (pg_temp.p(4), pg_temp.p(4));
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.p(n), 'Partant ' || n, now(), n = 5 from generate_series(1, 5) n;
insert into push_subscriptions (endpoint, user_id, p256dh, auth)
values ('https://push.example.test/left-3', pg_temp.p(3), 'k', 'a');

insert into athletes (id, slug, name, country_code, gender) values
  ('a2954000-0000-0000-0000-000000000001', 'left-un', 'Partie Un', 'FRA', 'F');
-- Matchday 1 is over (its event has a result), matchday 2 is being played, matchday 3 is to come.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.c(n), 'left-c' || n, 'Journee ' || n, current_date - 3 + n, current_date - 3 + n
from generate_series(1, 3) n;
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at, status)
select ('e2954000-0000-0000-0000-00000000000' || n)::uuid, pg_temp.c(n), 'left-100-' || n, '100 m',
       'F', now() - interval '5 days' + n * interval '1 day',
       now() - interval '5 days' + n * interval '1 day',
       case when n = 1 then 'finished' else 'upcoming' end::event_status
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select ('e2954000-0000-0000-0000-00000000000' || n)::uuid, 'a2954000-0000-0000-0000-000000000001'
from generate_series(1, 3) n;
insert into results (event_id, athlete_id, rank)
values ('e2954000-0000-0000-0000-000000000001', 'a2954000-0000-0000-0000-000000000001', 1);

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at)
values (pg_temp.l(1), 'Ligue Partant', pg_temp.p(1), public_manager_rules(),
        array[pg_temp.c(1), pg_temp.c(2), pg_temp.c(3)], now() - interval '20 days');
insert into manager_members (league_id, user_id, joined_at)
select pg_temp.l(1), pg_temp.p(n), now() - interval '20 days' + n * interval '1 hour'
from generate_series(1, 4) n;
insert into manager_matchdays (league_id, round, competition_id, bonus)
select pg_temp.l(1), n, pg_temp.c(n), false from generate_series(1, 3) n;
insert into manager_fixtures (league_id, round, home_id, away_id) values
  (pg_temp.l(1), 1, pg_temp.p(1), pg_temp.p(2)), (pg_temp.l(1), 1, pg_temp.p(3), pg_temp.p(4)),
  (pg_temp.l(1), 2, pg_temp.p(2), pg_temp.p(3)), (pg_temp.l(1), 2, pg_temp.p(4), pg_temp.p(1)),
  (pg_temp.l(1), 3, pg_temp.p(1), pg_temp.p(3)), (pg_temp.l(1), 3, pg_temp.p(2), pg_temp.p(4));
update manager_leagues set mercato_closed_at = now() - interval '10 days' where id = pg_temp.l(1);

-- The lines the app sends: [player, total], every participant.
create function pg_temp.lines(p_totals int[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('league_id', pg_temp.l(1), 'user_id', pg_temp.p(n::int),
           'lined_up', true, 'total', t, 'hungarian', t, 'bonus', 0, 'athletes', '[]'::jsonb))
  from unnest(p_totals) with ordinality as x(t, n) where t is not null
$$;
grant execute on function pg_temp.lines(int[]) to authenticated;
create function pg_temp.score(p_competition int, p_totals int[]) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(5);
  set local role authenticated;
  perform admin_set_manager_scores(pg_temp.c(p_competition), pg_temp.lines(p_totals));
  reset role;
end $$;
-- Every head-to-head of a matchday as a player reads it, « parti » for a side nobody holds.
create function pg_temp.duels(p_round int) returns text[] language sql as $$
  select array_agg(line order by line collate "C") from (
  select format('%s %s-%s %s', coalesce(hp.pseudo, 'parti'), coalesce(h.total, 0),
                coalesce(a.total, 0), coalesce(ap.pseudo, 'parti')) as line
  from manager_fixtures f
  join manager_matchdays m on m.league_id = f.league_id and m.round = f.round
  left join profiles hp on hp.id = f.home_id
  left join profiles ap on ap.id = f.away_id
  left join manager_scores h on h.league_id = f.league_id and h.competition_id = m.competition_id
                            and h.user_id = f.home_id
  left join manager_scores a on a.league_id = f.league_id and a.competition_id = m.competition_id
                            and a.user_id = f.away_id
  where f.league_id = pg_temp.l(1) and f.round = p_round) duels
$$;
-- Whether anything of the season still carries the id of a player.
create function pg_temp.traces(n int) returns int language sql as $$
  select (select count(*) from manager_fixtures where pg_temp.p(n) in (home_id, away_id))::int
       + (select count(*) from manager_scores where user_id = pg_temp.p(n))::int
       + (select count(*) from manager_honours h
          where h::text like '%' || pg_temp.p(n)::text || '%')::int
$$;

select pg_temp.score(1, array[900, 800, 700, 950]);
select pg_temp.score(2, array[100, 200, 300, 400]);
select ok((select bool_and(complete) from manager_scores where competition_id = pg_temp.c(1))
          and (select bool_and(not complete) from manager_scores where competition_id = pg_temp.c(2)),
  'matchday 1 is over, matchday 2 still provisional');

-- Rights: nobody calls the new functions.
select ok(not has_function_privilege('anon', 'private.follow_manager_member()', 'execute')
          and not has_function_privilege('authenticated', 'private.follow_manager_member()', 'execute'),
  'nobody empties a place by hand');
select ok(not has_function_privilege('anon', 'private.manager_players(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.manager_players(uuid)', 'execute'),
  'nobody reads the players of any league');
select ok(not has_function_privilege('anon', 'private.settled_manager_scores(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'private.settled_manager_scores(uuid)',
                                         'execute'),
  'nobody reads the settled scores of any league');

-- 4 beat 3 on matchday 1, then deletes their account.
select pg_temp.act_as(4);
set local role authenticated;
select lives_ok($$select delete_my_account()$$, 'a participant deletes their account');
reset role;
select ok(not exists (select 1 from profiles where id = pg_temp.p(4)), 'the account is gone');
select is(pg_temp.duels(1), array['Partant 1 900-800 Partant 2', 'Partant 3 700-950 parti'],
  'the head-to-heads already played keep their scores');
select is(pg_temp.duels(2), array['Partant 2 200-300 Partant 3', 'parti 0-100 Partant 1'],
  'on the matchday being played, the place scores 0');
select is(pg_temp.traces(4), 0, 'nothing of the season carries the id of the account');
select is((select count(distinct x)::int from manager_fixtures f, unnest(array[home_id, away_id]) x
           where f.league_id = pg_temp.l(1)
             and not exists (select 1 from profiles where id = x)), 1,
  'the place keeps one id for the whole season');

select is((select r.points from private.manager_replacement_numbers(pg_temp.l(1), pg_temp.p(3)) r),
  3, 'the points of the opponent do not count the empty place out');
select is((select array[r.rank, r.members]
           from private.manager_replacement_numbers(pg_temp.l(1), pg_temp.p(1)) r), array[1, 4],
  'the ranks still count the place');

-- What the others read.
select pg_temp.act_as(3);
set local role authenticated;
select is((select d #>> '{away,pseudo}' from jsonb_array_elements(
             manager_feed(pg_temp.l(1)) -> 'duels') d
           where d #>> '{home,pseudo}' = 'Partant 3' and (d ->> 'round')::int = 1), null,
  'the feed gives no pseudo for the place');
select is((select (d #>> '{away,score}')::int from jsonb_array_elements(
             manager_feed(pg_temp.l(1)) -> 'duels') d
           where d #>> '{home,pseudo}' = 'Partant 3' and (d ->> 'round')::int = 1), 950,
  'the feed still tells their head-to-head');
reset role;
select is((select payload -> 'opponent' from private.manager_reminder_candidates()
           where user_id = pg_temp.p(3) and kind = 'duel_over'), 'null'::jsonb,
  'the opponent is still told their head-to-head is over');

-- The results of matchday 1 are sent again: what was played against the place does not move, a
-- line computed before the departure (4) is not stored.
select pg_temp.score(1, array[901, 801, 1, 2]);
select is(pg_temp.duels(1), array['Partant 1 901-801 Partant 2', 'Partant 3 700-950 parti'],
  'computed again, the head-to-head against the place does not move');
select is(pg_temp.traces(4), 0, 'a late line does not bring the account back');

-- A result taken back: the whole matchday is provisional again, the place with the others.
delete from results where event_id = 'e2954000-0000-0000-0000-000000000001';
select pg_temp.score(1, array[900, 800, 700]);
select is((select count(*)::int from manager_scores
           where competition_id = pg_temp.c(1) and complete), 0,
  'a matchday taken back counts for nobody, the place included');
insert into results (event_id, athlete_id, rank)
values ('e2954000-0000-0000-0000-000000000001', 'a2954000-0000-0000-0000-000000000001', 1);
select pg_temp.score(1, array[900, 800, 700]);
select is((select count(*)::int from manager_scores
           where competition_id = pg_temp.c(1) and complete), 4,
  'it counts again for everyone once the result is back');

-- Matchday 2 ends: one point is enough against the place.
insert into results (event_id, athlete_id, rank)
values ('e2954000-0000-0000-0000-000000000002', 'a2954000-0000-0000-0000-000000000001', 1);
select pg_temp.score(2, array[1, 200, 300]);
select is(pg_temp.duels(2), array['Partant 2 200-300 Partant 3', 'parti 0-1 Partant 1'],
  'one point beats the empty place');

-- An admin removes 2: same rule.
select pg_temp.act_as(5);
set local role authenticated;
select lives_ok($$select admin_remove_manager_member(pg_temp.l(1), pg_temp.p(2))$$,
  'an admin removes a participant');
reset role;
select is(pg_temp.duels(1), array['Partant 1 900-800 parti', 'Partant 3 700-950 parti'],
  'the head-to-heads played against the removed one keep their scores');
select is(pg_temp.duels(3), array['Partant 1 0-0 Partant 3', 'parti 0-0 parti'],
  'the head-to-heads to come stay in the schedule');
select is(pg_temp.traces(2), 0, 'nothing of the season carries the id of the removed one');
select ok(exists (select 1 from profiles where id = pg_temp.p(2)), 'their account stays');
select is((select count(distinct x)::int from manager_fixtures f, unnest(array[home_id, away_id]) x
           where f.league_id = pg_temp.l(1)
             and not exists (select 1 from profiles where id = x)), 2,
  'two places are two teams');

-- The season ends: the empty places are in the final standings.
insert into results (event_id, athlete_id, rank)
values ('e2954000-0000-0000-0000-000000000003', 'a2954000-0000-0000-0000-000000000001', 1);
select pg_temp.score(3, array[50, null, 60]);
select is((select array_agg(format('%s %s', coalesce(p.pseudo, 'parti'), x ->> 'points') order by n)
           from manager_honours h, jsonb_array_elements(h.standings) with ordinality as s(x, n)
           left join profiles p on p.id = (x ->> 'user_id')::uuid
           where h.league_id = pg_temp.l(1)),
  array['Partant 1 6', 'Partant 3 6', 'parti 4', 'parti 1'],
  'the final standings keep the points of the empty places');
select is((select champion_id from manager_honours where league_id = pg_temp.l(1)), pg_temp.p(1),
  'the first is champion');

-- The champion's account is deleted once the season is over: the honours keep their figures.
select pg_temp.act_as(5);
set local role authenticated;
select lives_ok($$select admin_delete_player(pg_temp.p(1), 'Spam')$$,
  'an admin deletes the champion');
reset role;
select is((select array_agg((x ->> 'points')::int order by n)
           from manager_honours h, jsonb_array_elements(h.standings) with ordinality as s(x, n)
           where h.league_id = pg_temp.l(1)), array[6, 6, 4, 1],
  'the honours keep every line of the final standings');
select is(pg_temp.traces(1), 0, 'the honours do not carry the id of the champion');

-- A champion who only leaves the league: their account stays, not their name in the honours.
insert into auth.users (id, email)
select pg_temp.p(n), 'left-' || n || '@example.test' from generate_series(6, 7) n;
insert into profiles (id, pseudo, age_confirmed_at)
select pg_temp.p(n), 'Partant ' || n, now() from generate_series(6, 7) n;
insert into manager_leagues (id, name, owner_id, rules, mercato_opened_at)
values (pg_temp.l(2), 'Ligue Finie', pg_temp.p(6), public_manager_rules(), now() - interval '9 days');
insert into manager_members (league_id, user_id)
values (pg_temp.l(2), pg_temp.p(6)), (pg_temp.l(2), pg_temp.p(7));
insert into manager_honours (league_id, champion_id, standings, duels, players)
values (pg_temp.l(2), pg_temp.p(7),
        jsonb_build_array(jsonb_build_object('user_id', pg_temp.p(7), 'rank', 1, 'points', 3),
                          jsonb_build_object('user_id', pg_temp.p(6), 'rank', 2, 'points', 0)),
        '[]', jsonb_build_array(jsonb_build_object('user_id', pg_temp.p(7), 'manager_points', 9)));
delete from manager_members where league_id = pg_temp.l(2) and user_id = pg_temp.p(7);
select is((select array[(champion_id is null)::text, standings #>> '{0,points}',
                        standings #>> '{1,user_id}',
                        (standings #>> '{0,user_id}' = players #>> '{0,user_id}')::text]
           from manager_honours where league_id = pg_temp.l(2)),
  array['true', '3', pg_temp.p(6)::text, 'true'],
  'a champion who leaves stays first of the standings, without their id');

-- A league deleted takes the lines of its empty places away.
insert into manager_matchdays (league_id, round, competition_id, bonus)
values (pg_temp.l(2), 1, pg_temp.c(1), false);
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus)
values (pg_temp.l(2), pg_temp.c(1), gen_random_uuid(), false, 0, 0, 0);
select lives_ok($$delete from manager_leagues where id = pg_temp.l(2)$$, 'a league is deleted');
select is((select count(*)::int from manager_scores where league_id = pg_temp.l(2)), 0,
  'the scores of its empty places go with it');

select * from finish();
rollback;
