-- pgTAP: the lock of a published « Ma sélection » never comes after the start of the championship
-- (#2506). Dates or an event brought forward bring it forward, a lock that has passed never
-- reopens, and every page reads that same lock.
-- Run with `supabase test db`. Everything is rolled back at the end.
begin;
select plan(38);

create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('e2506000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.act_as(n int) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
grant execute on function pg_temp.u(int) to authenticated;
grant execute on function pg_temp.act_as(int) to authenticated;

-- 1 Ana, 2 the admin.
insert into auth.users (id, email)
select pg_temp.u(n), 'suit-' || n || '@example.test' from generate_series(1, 2) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.u(n), (array['Ana', 'Arbitre'])[n] || ' Suit', now(), n = 2
from generate_series(1, 2) n;

-- Championships in 60 days, their 100 m on the first day, the game locked in 40 days.
insert into competitions (slug, name, starts_on, ends_on)
select 'suit-' || s, 'Mondiaux ' || s, current_date + 60, current_date + 69
from unnest(array['dates', 'event', 'gone', 'ahead', 'soon', 'late', 'locked', 'draft']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
select id, slug || '-100m', '100 m', 'F', now() + interval '61 days', now() + interval '61 days',
       'final'
from competitions where slug like 'suit-%';
insert into national_team_games
  (competition_id, opens_on, lock_at, team_size, min_per_gender, selection_points, rare_bonus,
   rare_below_percent, rare_min_players, final_points, published_at)
select id, current_date + case slug when 'suit-soon' then 30 else -5 end,
       now() + case slug when 'suit-locked' then interval '-2 days' else interval '40 days' end,
       2, 0, 1, 2, 10, 50, '{8,7,6,5,4,3,2,1}',
       case when slug not in ('suit-draft', 'suit-late') then now() end
from competitions where slug like 'suit-%';
insert into athletes (id, slug, name, country_code, gender)
select md5('suit-' || n)::uuid, 'suit-' || n, 'Suit ' || n, 'FRA', case when n % 2 = 0 then 'F' else 'M' end
from generate_series(1, 60) n;
insert into national_team_picks (competition_id, user_id, athlete_id)
select id, pg_temp.u(1), md5('suit-1')::uuid from competitions where slug like 'suit-%';

-- The player picks another athlete, then the admin is back.
create function pg_temp.pick(p_game text) returns void language plpgsql as $$
begin
  perform pg_temp.act_as(1);
  perform set_national_team_pick('suit-' || p_game, md5('suit-2')::uuid, true);
  perform set_national_team_pick('suit-' || p_game, md5('suit-2')::uuid, false);
end $$;
create function pg_temp.lock_of(p_game text) returns timestamptz language sql as $$
  select g.lock_at from national_team_games g join competitions c on c.id = g.competition_id
  where c.slug = 'suit-' || p_game
$$;
create function pg_temp.starts(p_game text, p_days int) returns void language sql as $$
  select pg_temp.act_as(2);
  select admin_update_competition('suit-' || p_game, 'Mondiaux ' || p_game, 'international', null, null,
    current_date + p_days, current_date + p_days + 9)
$$;
create function pg_temp.event_starts(p_game text, p_in interval) returns void language sql as $$
  select pg_temp.act_as(2);
  select admin_update_event('suit-' || p_game || '-100m', 'final', now() + p_in, now() + p_in,
    false, 'Horaire changé')
$$;
create function pg_temp.midnight(p_days int) returns timestamptz language sql stable as $$
  select (current_date + p_days)::timestamp at time zone 'Europe/Paris'
$$;
grant execute on all functions in schema pg_temp to authenticated;

select ok(not has_function_privilege('authenticated', 'private.championship_start(uuid)', 'execute')
          and not has_function_privilege('anon', 'private.championship_start(uuid)', 'execute'),
  'the start of a championship is for the functions only');
select ok(not has_function_privilege('authenticated', 'private.national_team_lock_follows()', 'execute')
          and not has_function_privilege('anon', 'private.national_team_lock_follows()', 'execute'),
  'so is the trigger');

set local role authenticated;

-- The dates brought forward: locked from the start of the championship.
select lives_ok($$select pg_temp.pick('dates')$$, 'a player picks before the lock');
select lives_ok($$select pg_temp.starts('dates', -1)$$, 'the admin brings the dates forward');
select throws_ok($$select pg_temp.pick('dates')$$, 'FT119', null,
  'no pick once the championship has started');
select is(pg_temp.lock_of('dates'), pg_temp.midnight(-1), 'locked at the start of its first day');

-- Every page reads this lock.
select pg_temp.act_as(1);
select is((my_national_team('suit-dates') ->> 'lock_at')::timestamptz, pg_temp.midnight(-1),
  'the page of the player shows it');
select ok(not exists (select 1 from jsonb_array_elements(home_championship_games()) h
                      where h ->> 'slug' = 'suit-dates'), 'the home no longer asks for a pick');
select is((select count(*) from national_team_ranking('suit-dates')), 0::bigint,
  'no ranking without a result');
select pg_temp.act_as(2);
select is((admin_national_selection('suit-dates') ->> 'lock_at')::timestamptz, pg_temp.midnight(-1),
  'the real selection has the same lock');
select is((admin_national_team('suit-dates') -> 'game' ->> 'lock_at')::timestamptz,
  pg_temp.midnight(-1), 'so do the settings');
select lives_ok($$select admin_publish_national_selection('suit-dates',
  (now() at time zone 'Europe/Paris')::date, null,
  jsonb_build_array(jsonb_build_object('id', md5('suit-1')::uuid, 'points', 1, 'rare', false)),
  null, null)$$, 'the real selection can be entered');
select pg_temp.act_as(1);
select is((select points from national_team_ranking('suit-dates') where is_me), 1,
  'and the ranking is open');

-- Nothing reopens.
select lives_ok($$select pg_temp.starts('dates', 90)$$, 'the admin pushes the dates back');
select throws_ok($$select pg_temp.pick('dates')$$, 'FT119', null, 'the picks stay closed');
select is(pg_temp.lock_of('dates'), pg_temp.midnight(-1), 'at the same lock');

-- The first event brought forward.
select lives_ok($$select pg_temp.event_starts('event', '-1 hour')$$,
  'the admin brings the first event forward');
select throws_ok($$select pg_temp.pick('event')$$, 'FT119', null, 'no pick once it has started');
select lives_ok($$select pg_temp.event_starts('event', '61 days')$$, 'the event is pushed back');
select throws_ok($$select pg_temp.pick('event')$$, 'FT119', null, 'the picks stay closed');
select is(pg_temp.lock_of('event'), now() - interval '1 hour', 'at the time it had started');
select pg_temp.event_starts('gone', '-1 hour');
reset role;
delete from events where slug = 'suit-gone-100m';
set local role authenticated;
select throws_ok($$select pg_temp.pick('gone')$$, 'FT119', null,
  'nor does deleting the started event reopen them');

-- Brought forward but still ahead: the earlier of the two starts, and never after the lock set.
select pg_temp.starts('ahead', 20);
select is(pg_temp.lock_of('ahead'), pg_temp.midnight(20), 'the lock comes with the first day');
select lives_ok($$select pg_temp.pick('ahead')$$, 'the picks stay open until then');
select pg_temp.event_starts('ahead', '10 days');
select is(pg_temp.lock_of('ahead'), now() + interval '10 days', 'or with an earlier first event');
select pg_temp.event_starts('ahead', '61 days');
select pg_temp.starts('ahead', 60);
select is(pg_temp.lock_of('ahead'), now() + interval '40 days',
  'dates put right before the lock give back the lock set by the admin');
select pg_temp.event_starts('ahead', '50 days');
select pg_temp.starts('ahead', 90);
select is(pg_temp.lock_of('ahead'), now() + interval '40 days',
  'a start that stays after the lock changes nothing');
reset role;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, round)
select id, 'suit-ahead-200m', '200 m', 'F', now() + interval '15 days', now() + interval '15 days',
       'final' from competitions where slug = 'suit-ahead';
select is(pg_temp.lock_of('ahead'), now() + interval '15 days', 'an event added earlier counts');
delete from events where slug = 'suit-ahead-200m';
select is(pg_temp.lock_of('ahead'), now() + interval '40 days', 'until it is deleted');
set local role authenticated;

-- Before the opening, already locked, still a draft.
select lives_ok($$select pg_temp.starts('soon', -1)$$,
  'a championship brought forward before the opening of its game is accepted');
select is(pg_temp.lock_of('soon'), pg_temp.midnight(-1), 'and never opens');
select pg_temp.starts('locked', -20);
select is(pg_temp.lock_of('locked'), now() - interval '2 days', 'a lock already passed does not move');
select pg_temp.starts('draft', 20);
reset role;
select is(pg_temp.lock_of('draft'), now() + interval '40 days', 'a draft keeps the lock being set');
set local role authenticated;

-- An event already placed before the lock: the game is not published.
select pg_temp.event_starts('late', '30 days');
select throws_ok($$select admin_publish_national_team('suit-late')$$, 'FT115', null,
  'a lock after the first event is not published');
select pg_temp.event_starts('late', '61 days');
select lives_ok($$select admin_publish_national_team('suit-late')$$, 'a lock before it is');

-- The database moves the lock, nobody else, not even its owner.
reset role;
select throws_ok($$update national_team_games set lock_at = now() + interval '35 days'
  where lock_at = now() + interval '40 days' and published_at is not null$$, 'FT113', null,
  'a published lock is not brought forward by hand');
select throws_ok($$update national_team_games set chosen_lock_at = chosen_lock_at + interval '1 day'
  where published_at is not null$$, 'FT113', null, 'nor is the lock set by the admin');
select lives_ok($$delete from competitions where slug like 'suit-%'$$,
  'a competition is deleted with its events and its game');

select * from finish();
rollback;
