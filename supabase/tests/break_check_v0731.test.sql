-- pgTAP: the attacks of the v0.73.1 break check (#2769) the database pushes back, on its fixes only:
-- records (#2765), reopened gaps (#2766), cancelled finals of « Fidèle » (#2767), restored
-- sabotages and points of a cancelled final (#2768). What their own tests already replay is not
-- here. Rolled back at the end.
begin;
select plan(28);

create function pg_temp.id(p_kind text, p_n int) returns uuid language sql immutable as $$
  select ('c2769000-0000-0000-000' || p_kind || '-0000000000' || lpad(p_n::text, 2, '0'))::uuid
$$;
create function pg_temp.act_as(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.id('0', p_n),
    'role', 'authenticated', 'aal', 'aal2')::text, true)
$$;
insert into auth.users (id, email)
select pg_temp.id('0', n), 'break0731-' || n || '@example.test' from generate_series(1, 9) n;
insert into profiles (id, pseudo, age_confirmed_at, is_admin)
select pg_temp.id('0', n), 'Break0731 ' || n, now(), n = 9 from generate_series(1, 9) n;
select pg_temp.act_as(9);

-- 1. Records --------------------------------------------------------------------------------------------
-- Competition 1 outdoors (events 1 to 3), 2 indoors (event 4), 3 a draft outdoors (event 5).
insert into athletes (id, slug, name, country_code, gender, world_athletics_id, world_athletics_status)
select pg_temp.id('3', n), 'break0731-' || n, 'Break Athlete ' || n, 'FRA', 'F', '27690' || n, 'linked'
from generate_series(1, 9) n;
insert into competitions (id, slug, name, starts_on, ends_on, venue, is_draft) values
  (pg_temp.id('1', 1), 'break0731', 'Break 0731', '2027-06-01', '2027-06-03', 'outdoor', false),
  (pg_temp.id('1', 2), 'break0731-hall', 'Break Salle', '2027-02-01', '2027-02-02', 'indoor', false),
  (pg_temp.id('1', 3), 'break0731-draft', 'Break Brouillon', '2027-06-05', '2027-06-06', 'outdoor', true);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', c), 'break0731-r' || n, '100 m', 'F', at, at
from (values (1, 1, timestamptz '2027-06-01 18:00Z'), (2, 1, '2027-06-02 18:00Z'),
             (3, 1, '2027-06-03 18:00Z'), (4, 2, '2027-02-01 18:00Z'),
             (5, 3, '2027-06-05 18:00Z')) as e(n, c, at);
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(1, 5) e, generate_series(1, 9) a;
insert into athlete_records
  (athlete_id, discipline, kind, mark, mark_value, record_date, meeting_name, source)
select pg_temp.id('3', n), '100 m', kind, '10.90', 10.90, date '2027-05-01', 'Meeting Ancien',
       'world_athletics'
from generate_series(1, 6) n, unnest(array['pr', 'sb']) kind;

-- The sheet of an event, sent as the back-office does, with this athlete alone on it.
create function pg_temp.sheet(p_event int, p_athlete int, p_mark text) returns void language sql as $$
  select admin_set_performances(pg_temp.id('2', p_event), jsonb_build_array(jsonb_build_object(
    'athlete_id', pg_temp.id('3', p_athlete), 'place', 1, 'mark', p_mark)))
$$;
create function pg_temp.read(p_athlete int, p_mark text) returns void language sql as $$
  select admin_wa_save_record(pg_temp.id('3', p_athlete), '27690' || p_athlete, '100 m', kind,
    'outdoor', p_mark, p_mark::numeric, '2027-05-20', 'Meeting Lu')
  from unnest(array['pr', 'sb']) kind
$$;
create function pg_temp.type_record(p_athlete int, p_mark text) returns void language sql as $$
  select admin_set_athlete_record(pg_temp.id('3', p_athlete), '100 m', kind, p_mark, p_mark::numeric,
    '2027-05-01')
  from unnest(array['pr', 'sb']) kind
$$;
create function pg_temp.settle(p_athlete int, p_choice text) returns void language sql as $$
  select admin_settle_record_gap(pg_temp.id('3', p_athlete), '100 m', kind, p_choice)
  from unnest(array['pr', 'sb']) kind
$$;
create function pg_temp.records(p_athlete int, p_surface text default 'outdoor') returns text
language sql as $$
  select string_agg(concat_ws(' ', kind, mark, case when verified then 'verified' end), ', '
                    order by kind)
  from athlete_records where athlete_id = pg_temp.id('3', p_athlete) and surface = p_surface
$$;

-- Two wrong marks, one over the other, World Athletics read between them.
select pg_temp.sheet(1, 1, '10.12');
select pg_temp.read(1, '10.80');
select pg_temp.sheet(2, 1, '10.05');
select pg_temp.sheet(1, 1, '10.95');
select is(pg_temp.records(1), 'pr 10.05, sb 10.05', 'the second wrong mark still holds the records');
select pg_temp.sheet(2, 1, '10.92');
select is(pg_temp.records(1), 'pr 10.80, sb 10.80',
  'two wrong marks corrected in their order leave the marks read between them');
-- The other order: the first wrong mark comes out again, then goes too.
select pg_temp.sheet(1, 2, '10.12');
select pg_temp.sheet(2, 2, '10.05');
select pg_temp.read(2, '10.80');
select pg_temp.sheet(2, 2, '10.92');
select is(pg_temp.records(2), 'pr 10.12, sb 10.12', 'corrected first, the second gives the first back');
select pg_temp.sheet(1, 2, '10.95');
select is(pg_temp.records(2), 'pr 10.80, sb 10.80', '…which gives the marks read back in turn');
-- Read before, during, then after the correction.
select pg_temp.read(3, '10.85');
select pg_temp.sheet(1, 3, '10.12');
select pg_temp.read(3, '10.80');
select pg_temp.read(3, '10.78');
select pg_temp.sheet(1, 3, '10.92');
select is(pg_temp.records(3), 'pr 10.78, sb 10.78', 'read twice under a wrong mark, the last one stays');
select pg_temp.read(3, '10.77');
select is(pg_temp.records(3), 'pr 10.77, sb 10.77', 'and the next reading still replaces it');
-- The admin types the records while a wrong mark holds them.
select pg_temp.sheet(1, 4, '10.12');
select pg_temp.read(4, '10.80');
select pg_temp.type_record(4, '10.83');
select pg_temp.sheet(1, 4, '10.92');
select is(pg_temp.records(4), 'pr 10.83 verified, sb 10.83 verified',
  'records typed over the wrong mark do not move with its correction');
select pg_temp.sheet(2, 4, '10.05');
select pg_temp.sheet(2, 4, '10.99');
select is(pg_temp.records(4), 'pr 10.83 verified, sb 10.83 verified',
  'nor with the correction of a later one');
-- A draft published and a hall result while the wrong mark holds.
select pg_temp.sheet(1, 5, '10.12');
select pg_temp.sheet(5, 5, '10.70');
select pg_temp.sheet(4, 5, '10.60');
select is(pg_temp.records(5, 'indoor'), 'pr 10.60, sb 10.60', 'the hall has its own records');
select pg_temp.sheet(1, 5, '10.95');
select is(pg_temp.records(5), 'pr 10.90, sb 10.90', 'a draft and a hall result do not come out outdoors');
select pg_temp.sheet(1, 5, '10.12');
select admin_publish_competition('break0731-draft');
select is(pg_temp.records(5), 'pr 10.12, sb 10.12', 'the draft is published under a wrong mark');
select pg_temp.sheet(1, 5, '10.95');
select is(pg_temp.records(5), 'pr 10.70, sb 10.70', '…whose correction brings its result out');
-- The same event corrected twice under the wrong mark.
select pg_temp.sheet(1, 6, '10.95');
select pg_temp.sheet(2, 6, '10.05');
select pg_temp.sheet(1, 6, '10.70');
select pg_temp.sheet(1, 6, '10.95');
select pg_temp.sheet(2, 6, '10.92');
select is(pg_temp.records(6), 'pr 10.90, sb 10.90', 'a correction taken back does not come out');

-- 2. Gaps: take, correct, open again ---------------------------------------------------------------------
select pg_temp.type_record(n, '10.90') from unnest(array[7, 8, 9]) n;
-- Two wrong marks behind the gap, corrected one before « reopen », one after.
select pg_temp.sheet(1, 7, '10.12');
select pg_temp.sheet(2, 7, '10.05');
select pg_temp.read(7, '10.80');
select pg_temp.settle(7, 'take');
select pg_temp.sheet(2, 7, '10.92');
select pg_temp.settle(7, 'reopen');
select is(pg_temp.records(7), 'pr 10.12 verified, sb 10.12 verified',
  'opened again, only the mark corrected is gone');
select pg_temp.settle(7, 'take');
select pg_temp.settle(7, 'reopen');
select pg_temp.settle(7, 'take');
select pg_temp.sheet(1, 7, '10.95');
select pg_temp.settle(7, 'reopen');
select is(pg_temp.records(7), 'pr 10.90 verified, sb 10.90 verified',
  'taken and opened again three times, the records typed first come back');
select pg_temp.settle(7, 'reopen');
select is(pg_temp.records(7), 'pr 10.90 verified, sb 10.90 verified', '« reopen » sent twice does nothing');
-- The wrong result is taken off, then its final deleted, while the marks read are taken.
select pg_temp.sheet(3, 8, '10.12');
select pg_temp.read(8, '10.80');
select pg_temp.settle(8, 'take');
select pg_temp.sheet(3, 8, null);
select admin_delete_event('break0731-r3');
select pg_temp.settle(8, 'reopen');
select is(pg_temp.records(8), 'pr 10.90 verified, sb 10.90 verified',
  'a final deleted since does not bring its mark back');
-- Without the right to.
select pg_temp.act_as(1);
set local role authenticated;
select throws_ok($$select admin_settle_record_gap('c2769000-0000-0000-0003-000000000007', '100 m', 'pr', 'take')$$,
  '42501', null, 'a player does not settle a gap');
reset role;

-- 3. « Fidèle »: the finals asked for ---------------------------------------------------------------------
-- Competition 4: finals 11 to 13, tomorrow, one league with the players 1 to 7.
insert into competitions (id, slug, name, starts_on, ends_on)
select pg_temp.id('1', 4), 'break0731-day', 'Break Jour', d, d + 2
from (select (now() at time zone 'Europe/Paris')::date as d) today;
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select pg_temp.id('2', n), pg_temp.id('1', 4), 'break0731-f' || n, '100 m', 'F', 'final',
       now() + interval '1 day', now() + interval '1 day'
from generate_series(11, 13) n;
insert into entries (event_id, athlete_id)
select pg_temp.id('2', e), pg_temp.id('3', a) from generate_series(11, 13) e, generate_series(1, 3) a;
-- The finals the profile asks the caller for, by the last digit of their id.
create function pg_temp.finals() returns text language sql as $$
  select coalesce(string_agg(right(f ->> 'eventId', 1), '' order by f ->> 'eventId'), '')
  from jsonb_array_elements(my_season(array['break0731-day']) -> 'finals') f
$$;
select pg_temp.act_as(9);
select admin_cancel_event('break0731-f12', 'weather');
select is(pg_temp.finals(), '13', 'a cancelled final is not asked for');
select admin_restore_event('break0731-f12');
select is(pg_temp.finals(), '123', 'restored, it is again');
select admin_cancel_competition_rest('break0731-day', 'weather');
select is(pg_temp.finals(), '', 'a day cancelled whole asks for none');
select admin_restore_event('break0731-f' || n) from generate_series(11, 13) n;
select is(pg_temp.finals(), '123', 'restored whole, it asks for all of them');

-- 4. Three sabotages on one target, over and over -----------------------------------------------------------
insert into leagues (id, name, owner_id, created_at)
values (pg_temp.id('4', 1), 'Break 0731', pg_temp.id('0', 1), now() - interval '2 days');
insert into league_members (league_id, user_id)
select pg_temp.id('4', 1), pg_temp.id('0', u) from generate_series(1, 7) u;
update league_memberships set joined_at = now() - interval '2 days'
where league_id = pg_temp.id('4', 1);
insert into league_competitions (league_id, competition_id, added_at)
values (pg_temp.id('4', 1), pg_temp.id('1', 4), now() - interval '2 days');
insert into league_jokers (league_id, kind) values (pg_temp.id('4', 1), 'sabotage')
on conflict do nothing;
insert into predictions (user_id, event_id, competition_id, p1, p2, p3)
select pg_temp.id('0', u), pg_temp.id('2', e), pg_temp.id('1', 4),
       pg_temp.id('3', 1), pg_temp.id('3', 2), pg_temp.id('3', 3)
from generate_series(1, 7) u, generate_series(11, 13) e;
insert into league_predictions (league_id, user_id, event_id)
select pg_temp.id('4', 1), user_id, event_id from predictions
where competition_id = pg_temp.id('1', 4)
on conflict do nothing;
insert into league_joker_plays (league_id, user_id, event_id, kind, target_id, played_at)
select pg_temp.id('4', 1), pg_temp.id('0', u), pg_temp.id('2', 11), 'sabotage', pg_temp.id('0', 5),
       now() - interval '1 hour' + u * interval '1 minute'
from generate_series(1, 3) u;
update events set starts_at = now(), lock_at = now() where id = pg_temp.id('2', 11);
create function pg_temp.sabotage(p_n int, p_event int) returns void language sql as $$
  select pg_temp.act_as(p_n);
  select play_league_joker(pg_temp.id('4', 1), pg_temp.id('2', p_event), 'sabotage', pg_temp.id('0', 5));
  select pg_temp.act_as(9);
$$;
-- The sabotages down, « player@final », those back in a hand left out.
create function pg_temp.down() returns text language sql as $$
  select string_agg(right(user_id::text, 1) || '@' || right(event_id::text, 1), ' '
                    order by user_id, event_id)
  from league_joker_plays_of(pg_temp.id('4', 1)) where not missed
$$;
select is(pg_temp.down(), '1@1', 'of three sabotages on one target, the first hits');
select admin_cancel_event('break0731-f11', 'weather');
select admin_restore_event('break0731-f11');
select admin_cancel_event('break0731-f11', 'weather');
select admin_restore_event('break0731-f11');
select is(pg_temp.down(), '1@1', 'cancelled and restored twice, still the first alone');
select admin_cancel_event('break0731-f11', 'weather');
select pg_temp.sabotage(1, 12);
select admin_restore_event('break0731-f11');
select is(pg_temp.down(), '1@2 2@1', 'the first played elsewhere, the second hits');
select admin_cancel_event('break0731-f11', 'weather');
select pg_temp.sabotage(2, 13);
-- The final where the first went is cancelled too, and restored last.
select admin_cancel_event('break0731-f12', 'weather');
select admin_restore_event('break0731-f11');
select admin_restore_event('break0731-f12');
select is(pg_temp.down(), '1@2 2@3 3@1', 'each of the three has one sabotage down, whatever the order');

-- 5. Points while a final is cancelled ----------------------------------------------------------------------
select admin_cancel_event('break0731-f11', 'weather');
select throws_ok(
  $$select set_event_scores('c2769000-0000-0000-0002-000000000011', '[]')$$, 'FT139', null,
  'an empty computation is refused too on a cancelled final');
select admin_restore_event('break0731-f11');
select set_event_scores(pg_temp.id('2', 11), jsonb_build_array(jsonb_build_object(
  'user_id', pg_temp.id('0', 1), 'points', 12)));
select is((select sum(points)::int from score_events where event_id = pg_temp.id('2', 11)), 12,
  'restored, the final takes its points');

select * from finish();
rollback;
