-- pgTAP: the attacks of the v0.68.1 break check (#2507) on its three fixes, beyond those already
-- replayed in national_team_ranking, pentathlon_ranking, championship_home, pentathlon_questions and
-- national_team_lock_follows. Exclusions from a league and from the general ranking are undone one
-- by one, a blocked cheater stays out once unblocked, a trophy already drawn goes to the next player
-- at the next draw; nothing of a draft competition is read, by any way, until it is published; the
-- lock holds to the second when the championship moves, whichever function moves it.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(55);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('e2507000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.c(p_code text) returns uuid language sql immutable as $$
  select md5('casse681-' || p_code)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
create function pg_temp.season() returns int language sql stable as $$
  select public.season_of((now() at time zone 'Europe/Paris')::date)
$$;
create function pg_temp.midnight(p_days int) returns timestamptz language sql stable as $$
  select ((now() at time zone 'Europe/Paris')::date + p_days)::timestamp at time zone 'Europe/Paris'
$$;

-- 1 Ana, the cheater, first of both games; 2 Bob, second; 3 Cleo, third; 4 the admin.
insert into auth.users (id, email)
select pg_temp.u(n), 'casse681-' || n || '@example.test' from generate_series(1, 4) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), (array['Ana', 'Bob', 'Cleo', 'Arbitre'])[n] || ' Casse681', now(), n = 4
from generate_series(1, 4) n;
insert into leagues (id, name, owner_id) values (pg_temp.c('league'), 'Ligue Casse681', pg_temp.u(1));
insert into league_members (league_id, user_id, role)
select pg_temp.c('league'), pg_temp.u(n), (case n when 1 then 'owner' else 'member' end)::league_role
from generate_series(1, 3) n;
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.c('a' || n), 'casse681-a' || n, 'Casse681 A' || n, 'FRA', 'F'
from generate_series(1, 4) n;

-- `over` ends today, both games to rank; `draft` is not published; the others start in 60 days.
insert into competitions (id, slug, name, starts_on, ends_on, is_draft)
select pg_temp.c(s), 'casse681-' || s, 'Mondiaux ' || s, d.day - case s when 'over' then 2 else -60 end,
       d.day + case s when 'over' then 0 else 69 end, s = 'draft'
from unnest(array['over', 'draft', 'second', 'shift', 'days', 'bare']) s,
     (select (now() at time zone 'Europe/Paris')::date as day) d;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
select pg_temp.c(s), 'casse681-' || s || '-' || k, case k when 1 then '100 m' else '200 m' end, 'F',
       at, at, 'final'
from unnest(array['over', 'draft', 'second', 'shift', 'days', 'bare']) s, generate_series(1, 2) k,
     lateral (select case s when 'over' then now() - interval '3 days'
                            else pg_temp.midnight(60) + interval '10 hours' end
                     + make_interval(days => k - 1) as at) t;
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date - 9, now() + case slug when 'casse681-over' then interval '-5 days'
                                               else interval '40 days' end,
       4, 0, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}', now()
from competitions where slug like 'casse681-%';
insert into pentathlons (competition_id, opens_on)
select pg_temp.c(s), current_date - 5 from unnest(array['over', 'draft']) s;
insert into bonus_questions (id, competition_id, position, label, answer_type, points)
select pg_temp.c(s || n), pg_temp.c(s), n, 'Question ' || n, 'yes_no', 1000
from unnest(array['over', 'draft']) s, generate_series(1, 5) n;
update pentathlons set published_at = now() where competition_id in (pg_temp.c('over'), pg_temp.c('draft'));

-- Ana has three athletes really selected and three right answers, Bob two, Cleo one.
insert into national_team_picks (competition_id, user_id, athlete_id)
select pg_temp.c('over'), pg_temp.u(n), pg_temp.c('a' || a)
from generate_series(1, 3) n, generate_series(1, 4 - n) a;
insert into national_team_selections (competition_id, announced_on) values (pg_temp.c('over'), current_date);
insert into national_team_selected (competition_id, athlete_id, rare, points)
select pg_temp.c('over'), pg_temp.c('a' || a), false, 1 from generate_series(1, 3) a;
insert into bonus_answers (question_id, user_id, answer, points_awarded)
select pg_temp.c('over' || q), pg_temp.u(n), 'yes', 1000
from generate_series(1, 3) n, generate_series(1, 4 - n) q;
update bonus_questions set correct_answers = '{yes}' where competition_id = pg_temp.c('over');
update pentathlons set ranked_at = now() where competition_id = pg_temp.c('over');

-- What everybody reads of the championship over: each game, the league, the winners, the places.
create function pg_temp.national(p_league uuid default null) returns text language sql stable as $$
  select string_agg(split_part(pseudo, ' ', 1) || rank, ' ' order by line_no)
  from national_team_ranking('casse681-over', p_league)
$$;
create function pg_temp.pentathlon() returns text language sql stable as $$
  select string_agg(split_part(pseudo, ' ', 1) || rank, ' ' order by line_no)
  from pentathlon_ranking('casse681-over')
$$;
create function pg_temp.everywhere() returns text language sql stable as $$
  select concat_ws(' | ', pg_temp.national(), pg_temp.national(pg_temp.c('league')),
                   pg_temp.pentathlon())
$$;
create function pg_temp.winners() returns text language plpgsql stable as $$
begin
  return (select string_agg(p.pseudo, ',' order by g.game)
    from (values ('national_teams'), ('pentathlons')) g(game),
         jsonb_array_elements(admin_trophy_facts(pg_temp.season()) -> g.game) t,
         jsonb_array_elements_text(t -> 'winners') w
    join profiles p on p.id = w::uuid
    where t ->> 'id' = pg_temp.c('over')::text);
end $$;
create function pg_temp.home() returns text language sql stable as $$
  select concat_ws(' ', h #>> '{national_team,announcement,rank}', h #>> '{national_team,final,rank}',
                   h #>> '{national_team,final,players}', h #>> '{pentathlon,final,rank}',
                   h #>> '{pentathlon,final,players}')
  from jsonb_array_elements(home_championship_games()) h where h ->> 'slug' = 'casse681-over'
$$;
create function pg_temp.exclude(p_key text, p_league uuid) returns void language sql as $$
  select set_config('test.' || p_key, admin_exclude_from_ranking(array[pg_temp.u(1)], p_league,
    pg_temp.season(), 'multi_account')::text, true)
$$;
create function pg_temp.undo(p_key text) returns void language sql as $$
  select admin_undo_action(current_setting('test.' || p_key)::uuid)
$$;
-- The draw stores what the facts name.
create function pg_temp.draw() returns void language plpgsql as $$
begin
  perform admin_replace_trophies(pg_temp.season(), (
    select coalesce(jsonb_agg(jsonb_build_object('user_id', w, 'kind', g.kind, 'metal', 'gold',
      'league_id', t ->> 'id', 'league_name', t ->> 'name', 'animal', 'renard')), '[]')
    from (values ('national_teams', 'national_team'), ('pentathlons', 'pentathlon')) g(game, kind),
         jsonb_array_elements(admin_trophy_facts(pg_temp.season()) -> g.game) t,
         jsonb_array_elements_text(t -> 'winners') w
    where t ->> 'id' = pg_temp.c('over')::text), '[]', '[]');
end $$;
create function pg_temp.roll() returns text language sql stable as $$
  select string_agg(split_part(pseudo, ' ', 1), ',' order by kind)
  from admin_trophy_roll(pg_temp.season()) where league_id = pg_temp.c('over')
$$;
create function pg_temp.pick(p_game text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(2);
  perform set_national_team_pick('casse681-' || p_game, pg_temp.c('a4'), true);
  perform set_national_team_pick('casse681-' || p_game, pg_temp.c('a4'), false);
end $$;
create function pg_temp.lock_of(p_game text) returns timestamptz language sql stable as $$
  select lock_at from national_team_games where competition_id = pg_temp.c(p_game)
$$;
create function pg_temp.event_starts(p_event text, p_at timestamptz) returns void language sql as $$
  select pg_temp.act_as(4);
  select admin_update_event('casse681-' || p_event, 'final', p_at, p_at, false, 'Horaire changé')
$$;
create function pg_temp.starts(p_game text, p_days int) returns void language sql as $$
  select pg_temp.act_as(4);
  select admin_update_competition('casse681-' || p_game, 'Mondiaux ' || p_game, 'international', null,
    null, (now() at time zone 'Europe/Paris')::date + p_days,
    (now() at time zone 'Europe/Paris')::date + p_days + 9)
$$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- 1. The exclusion.
set local role authenticated;
select pg_temp.act_as(1);
select is(pg_temp.everywhere(), 'Ana1 Bob2 Cleo3 | Ana1 Bob2 Cleo3 | Ana1 Bob2 Cleo3',
  'the cheater is first everywhere');
select is(pg_temp.home(), '1 1 3 1 3', 'and on her home');
select throws_ok($$select pg_temp.exclude('player', null)$$, '42501', null,
  'a player excludes nobody');
select throws_ok($$delete from ranking_exclusions$$, '42501', null, 'nor lifts an exclusion');
select pg_temp.act_as(4);
select is(pg_temp.winners(), 'Ana Casse681,Ana Casse681', 'she wins both trophies');
select pg_temp.draw();
select is(pg_temp.roll(), 'Ana,Ana', 'drawn before anybody excluded her');

-- Both exclusions, undone one by one, in one order then the other.
select pg_temp.exclude('league', pg_temp.c('league'));
select is(pg_temp.winners(), 'Ana Casse681,Ana Casse681', 'out of a league, she still wins');
select pg_temp.exclude('general', null);
select throws_ok($$select pg_temp.exclude('twice', null)$$, 'FT101', null,
  'she is not excluded twice from the same ranking');
select pg_temp.act_as(2);
select is(pg_temp.everywhere(), 'Bob1 Cleo2 | Bob1 Cleo2 | Bob1 Cleo2', 'out of both, she is nowhere');
select is(pg_temp.home(), '1 1 2 1 2', 'the home of the next player moves up in both games');
select pg_temp.act_as(1);
select is(pg_temp.home(), null, 'she reads no place on hers');
select is((select count(*) from ranking_exclusions), 0::bigint, 'nor why');
select is(jsonb_array_length(my_national_team('casse681-over') -> 'picks'), 3, 'she keeps her picks');
select pg_temp.act_as(4);
select is(pg_temp.winners(), 'Bob Casse681,Bob Casse681', 'the trophies are for the next player');
select is(pg_temp.roll(), 'Ana,Ana', 'a trophy already drawn is not taken back alone');
select pg_temp.draw();
select is(pg_temp.roll(), 'Bob,Bob', 'the next draw gives it to the next player only');
select pg_temp.undo('league');
select is(pg_temp.everywhere(), 'Bob1 Cleo2 | Bob1 Cleo2 | Bob1 Cleo2',
  'the league exclusion undone, the general one still holds, in the league too')
from (select pg_temp.act_as(2)) as_bob;
select pg_temp.act_as(4);
select pg_temp.exclude('league', pg_temp.c('league'));
select pg_temp.undo('general');
select pg_temp.act_as(2);
select is(pg_temp.everywhere(), 'Ana1 Bob2 Cleo3 | Bob1 Cleo2 | Ana1 Bob2 Cleo3',
  'the general one undone first, only the league stays without her');
select pg_temp.act_as(4);
select throws_ok($$select pg_temp.undo('general')$$, 'FT069', null, 'nothing is undone twice');
select pg_temp.undo('league');
select pg_temp.draw();
select is(pg_temp.roll(), 'Ana,Ana', 'both undone, the next draw gives her trophies back');

-- Excluded and blocked: each one holds without the other.
select pg_temp.exclude('general', null);
reset role;
update profiles set blocked_at = now() where id = pg_temp.u(1);
set local role authenticated;
select pg_temp.act_as(2);
select is(pg_temp.everywhere(), 'Bob1 Cleo2 | Bob1 Cleo2 | Bob1 Cleo2', 'blocked too, she is nowhere');
select pg_temp.act_as(1);
select is(home_championship_games(), '[]'::jsonb, 'and her home is empty');
reset role;
update profiles set blocked_at = null where id = pg_temp.u(1);
set local role authenticated;
select pg_temp.act_as(2);
select is(pg_temp.everywhere(), 'Bob1 Cleo2 | Bob1 Cleo2 | Bob1 Cleo2',
  'unblocked, she is still excluded');
reset role;
update profiles set blocked_at = now() where id = pg_temp.u(1);
set local role authenticated;
select pg_temp.act_as(4);
select pg_temp.undo('general');
select is(pg_temp.winners(), 'Bob Casse681,Bob Casse681', 'the exclusion undone, she is still blocked');

-- 2. The draft: read directly, through the functions, signed in or not.
select pg_temp.act_as(2);
create function pg_temp.direct() returns text language sql stable as $$
  select concat_ws(' ', (select count(*) from competitions where id = pg_temp.c('draft')),
    (select count(*) from pentathlons where competition_id = pg_temp.c('draft')),
    (select count(*) from bonus_questions where competition_id = pg_temp.c('draft')),
    (select count(*) from bonus_questions where id = pg_temp.c('draft1')),
    (select count(*) from national_team_games where competition_id = pg_temp.c('draft')))
$$;
select is(pg_temp.direct(), '0 0 0 0 0', 'nothing of a draft competition is read directly');
select is(pentathlon_lock_at(pg_temp.c('draft')), null, 'nor when it starts');
select is(my_pentathlon('casse681-draft'), null, 'nor its questions through the page');
select is(my_national_team('casse681-draft'), null, 'nor the rules of Ma sélection');
select ok(not exists (select 1 from jsonb_array_elements(home_championship_games()) h
                      where h ->> 'slug' = 'casse681-draft'), 'nor anything on the home');
select throws_ok($$select answer_pentathlon(pg_temp.c('draft1'), 'yes')$$, 'FT108', null,
  'a known question is not answered');
select throws_ok($$select admin_pentathlon('casse681-draft')$$, '42501', null,
  'the page of the admin stays closed to a player');
select throws_ok($$select admin_publish_competition('casse681-draft')$$, '42501', null,
  'who does not publish the competition');
update competitions set is_draft = false where id = pg_temp.c('draft');
select is(pg_temp.direct(), '0 0 0 0 0', 'not even directly');
set local role anon;
select throws_ok($$select competition_id from pentathlons$$, '42501', null, 'a visitor reads no pentathlon');
select throws_ok($$select id from bonus_questions$$, '42501', null, 'nor any question');
set local role authenticated;
select pg_temp.act_as(4);
select is(jsonb_array_length(admin_pentathlon('casse681-draft') -> 'questions'), 5,
  'the admin still reads the draft');
select lives_ok($$select admin_publish_competition('casse681-draft')$$, 'then publishes it');
select pg_temp.act_as(2);
select is(pg_temp.direct(), '1 1 5 1 1', 'everything is read once it is published');
select throws_ok($$select correct_answers from bonus_questions$$, '42501', null,
  'but the right answers');
select lives_ok($$select answer_pentathlon(pg_temp.c('draft1'), 'yes')$$, 'and answered');

-- 3. The lock, to the second, whichever function moves the championship.
select pg_temp.event_starts('second-1', now() + interval '5 minutes');
select lives_ok($$select pg_temp.pick('second')$$, 'a pick passes before the event brought forward');
select pg_temp.event_starts('second-1', now());
select is(pg_temp.lock_of('second'), now(), 'the event starts now, so does the lock');
select throws_ok($$select pg_temp.pick('second')$$, 'FT119', null, 'no pick at that very second');
select pg_temp.event_starts('second-1', now() + interval '61 days');
select throws_ok($$select pg_temp.pick('second')$$, 'FT119', null, 'nor once the event is pushed back');

-- The whole programme shifted (« Décaler aussi les épreuves »), there and back.
select pg_temp.act_as(4);
select admin_shift_competition_events('casse681-shift', -61);
select throws_ok($$select pg_temp.pick('shift')$$, 'FT119', null,
  'the programme shifted into the past locks the picks');
select pg_temp.act_as(4);
select admin_shift_competition_events('casse681-shift', 61);
select throws_ok($$select pg_temp.pick('shift')$$, 'FT119', null, 'and shifted back, reopens nothing');

-- The first day, at midnight in Paris: today is locked, tomorrow is not.
select pg_temp.starts('days', 1);
select is(pg_temp.lock_of('days'), pg_temp.midnight(1), 'a championship of tomorrow locks at midnight');
select lives_ok($$select pg_temp.pick('days')$$, 'a pick passes the day before');
select pg_temp.starts('days', 0);
select throws_ok($$select pg_temp.pick('days')$$, 'FT119', null, 'none on the first day');
select pg_temp.starts('days', 1);
select throws_ok($$select pg_temp.pick('days')$$, 'FT119', null, 'not even pushed back by a day');

-- A second event, then every event deleted: the first of them counts, then the first day.
select pg_temp.event_starts('bare-2', now() + interval '20 days');
select is(pg_temp.lock_of('bare'), now() + interval '20 days', 'any event brought forward counts');
reset role;
delete from events where competition_id = pg_temp.c('bare');
set local role authenticated;
select is(pg_temp.lock_of('bare'), now() + interval '40 days',
  'without any event left, the lock set by the admin is back');
select pg_temp.starts('bare', 10);
select is(pg_temp.lock_of('bare'), pg_temp.midnight(10), 'and still follows the first day');

-- A player moves nothing.
select pg_temp.act_as(2);
update events set starts_at = now() + interval '5 days' where competition_id = pg_temp.c('days');
select isnt((select min(starts_at) from events where competition_id = pg_temp.c('days')),
  now() + interval '5 days', 'a player does not move an event');
select throws_ok($$update national_team_games set lock_at = now() + interval '90 days'$$, '42501', null,
  'nor a lock');

select * from finish();
rollback;
