-- pgTAP: the attacks of the v0.69.4 break check (#2605) the database pushes back, on its only fix: a
-- first lock typed once its time was over counts for the scale as long as it stays in place (#2604).
-- What scale_late_first_lock.test.sql already replays is not here. Rolled back at the end.
begin;
select plan(33);

insert into auth.users (id, email) values
  ('c2605000-0000-0000-0000-000000000001', 'casse694-1@example.test'),
  ('c2605000-0000-0000-0000-000000000002', 'casse694-2@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2605000-0000-0000-0000-000000000001', 'Casse694 1', now(), true),
  ('c2605000-0000-0000-0000-000000000002', 'Casse694 2', now(), false);

-- « exact_slot » tells which lock counts: 7 for a date of last year, 3 for the 100 m, 9 for the
-- 200 m, 5 for the 300 m, 6 when none has passed.
delete from scale_versions where key = 'exact_slot';
insert into scale_versions (key, value, saved_at) values
  ('exact_slot', 7, now() - interval '400 days'),
  ('exact_slot', 3, now() - interval '4 hours'),
  ('exact_slot', 9, now() - interval '2 hours'),
  ('exact_slot', 5, now() - interval '80 minutes'),
  ('exact_slot', 6, now());

-- Each one: 100 m locked 3 hours ago, typed 10 minutes later; 300 m typed in time, locked 1 hour ago
-- (« before-… »: in 1 hour); 400 m to come. In « two-late », a 200 m locked 90 minutes ago, typed
-- 5 minutes later; in « …-year », the 100 m is mistyped a year back.
insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 'c2605-' || s, s, current_date - 1, current_date + 12, false
from unnest(array['before-corrected', 'before-deleted', 'before-year', 'before-import', 'before-early',
                  'year', 'two-late', 'delayed', 'swap', 'all-gone', 'one', 'other', 'shift',
                  'results', 'import', 'direct']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, c.slug || '-' || e.n, e.n || '00 m', 'F', now() + a.at, now() + a.at
from competitions c
cross join (values (1, interval '-3 hours'), (2, '-90 minutes'), (3, '-1 hour'), (4, '1 day')) as e (n, at)
cross join lateral (select case
  when e.n = 1 and c.slug like '%-year' then interval '-355 days'
  when e.n = 3 and c.slug like 'c2605-before-%' then '1 hour'
  else e.at end as at) a
where c.slug like 'c2605-%' and (e.n <> 2 or c.slug = 'c2605-two-late');
update events set lock_typed_at = now() - interval '170 minutes' where slug like 'c2605-%-1';
update events set lock_typed_at = now() - interval '85 minutes' where slug = 'c2605-two-late-2';
update events set lock_typed_late = false where slug like 'c2605-%-3';
update competitions set first_lock_at = null where slug like 'c2605-%';

create function pg_temp.exact(p_slug text) returns numeric language sql as
  $$select value from competition_scale('c2605-' || p_slug) where key = 'exact_slot'$$;
create function pg_temp.kept(p_slug text) returns timestamptz language sql as
  $$select first_lock_at from competitions where slug = 'c2605-' || p_slug$$;
create function pg_temp.move(p_slug text, p_n int, p_at interval) returns void language sql as $$
  select admin_update_event(format('c2605-%s-%s', p_slug, p_n), 'final', now() + p_at, now() + p_at,
                            true, 'Erreur')$$;
-- A program with one final of last year, by mistake, and one to come.
create function pg_temp.import(p_slug text) returns void language sql as $$
  select admin_import_program('c2605-' || p_slug, jsonb_agg(jsonb_build_object(
    'new_slug', format('c2605-%s-%s', p_slug, e.n), 'discipline', e.name, 'gender', 'M',
    'starts_at', now() + e.at, 'lock_at', now() + e.at, 'entries', '[]'::jsonb)), '[]')
  from (values (8, '800 m', interval '-355 days'), (15, '1500 m', interval '2 days')) as e (n, name, at)$$;
create function pg_temp.undo_import(p_slug text) returns void language sql as $$
  select admin_undo_action(id) from admin_actions
  where payload ->> 'action' = 'import_program' and payload ->> 'competition' = 'c2605-' || p_slug$$;
grant execute on function pg_temp.exact(text), pg_temp.kept(text), pg_temp.import(text),
  pg_temp.undo_import(text), pg_temp.move(text, int, interval) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2605000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- 1. Before the first lock typed in time ------------------------------------------------------------
select pg_temp.move('before-corrected', 4, '25 hours');
select is(pg_temp.exact('before-corrected'), 3::numeric, 'before any lock typed in time, the late one counts');
select pg_temp.move('before-corrected', 1, '10 days');
select is(pg_temp.kept('before-corrected'), null, 'corrected then, it is not kept');
select is(pg_temp.exact('before-corrected'), 6::numeric, 'and the scale in force counts');
select admin_delete_event('c2605-before-deleted-1');
select is(pg_temp.kept('before-deleted'), null, 'nor is it once deleted');
select is(pg_temp.exact('before-deleted'), 6::numeric, 'and the scale in force counts then too');
select pg_temp.move('before-year', 4, '25 hours');
select pg_temp.move('before-year', 1, '10 days');
select is(pg_temp.kept('before-year'), null, 'a date of last year, corrected after another event moved, is not kept');
select is(pg_temp.exact('before-year'), 6::numeric, 'and freezes no old scale (#2565)');

-- 2. After it ---------------------------------------------------------------------------------------
select pg_temp.move('year', 4, '25 hours');
select pg_temp.move('year', 1, '10 days');
select is(pg_temp.kept('year'), now() - interval '1 hour',
  'a date of last year corrected under way: the first lock typed in time is kept');
select is(pg_temp.exact('year'), 5::numeric, 'with its scale, not the one of last year');

select pg_temp.move('two-late', 1, '10 days');
select is(pg_temp.exact('two-late'), 9::numeric, 'two late locks, the first corrected: the second one counts');
select admin_delete_event('c2605-two-late-2');
select is(pg_temp.exact('two-late'), 5::numeric, 'deleted too: the first one typed in time counts');

-- The late event starts an hour later than typed: its lock has passed and does not move.
select admin_update_event('c2605-delayed-1', 'final', now() - interval '2 hours',
                          now() - interval '2 hours', false, 'Orage');
select is(pg_temp.exact('delayed'), 3::numeric, 'the late event delayed, its lock left as is: the scale stays');

-- 3. Several events in one request ------------------------------------------------------------------
reset role;
update events set starts_at = now() + interval '10 days', lock_at = now() + interval '10 days'
where slug in ('c2605-swap-1', 'c2605-swap-3');
select is(pg_temp.kept('swap'), now() - interval '1 hour',
  'the late event and the one typed in time put off together: the lock typed in time is kept');
select is(pg_temp.exact('swap'), 5::numeric, 'with its scale');
delete from events where slug like 'c2605-all-gone-%';
select is(pg_temp.exact('all-gone'), 5::numeric, 'the same when every event is deleted at once');
update events set starts_at = now() + interval '10 days', lock_at = now() + interval '10 days'
where slug in ('c2605-one-1', 'c2605-other-3');
select is(pg_temp.exact('one'), 5::numeric, 'two competitions in one request: the late lock corrected in one');
select is(pg_temp.exact('other'), 3::numeric, 'and left as is in the other');
set local role authenticated;
select admin_shift_competition_events('c2605-shift', 1);
select is(pg_temp.exact('shift'), 3::numeric, 'the whole competition put off by a day: the scale stays');

reset role;
insert into athletes (id, slug, name, country_code, gender)
select format('c2605000-0000-0000-0001-00000000000%s', n)::uuid, 'c2605-' || n, 'Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a
where e.slug in ('c2605-results-1', 'c2605-results-3', 'c2605-before-early-3') and a.slug like 'c2605-%';
create temp table podiums as
select e.id as event_id, e.slug, a.id as athlete_id, right(a.slug, 1)::int as rank
from events e join entries n on n.event_id = e.id join athletes a on a.id = n.athlete_id
where e.slug like 'c2605-%';
insert into results (event_id, athlete_id, rank)
select event_id, athlete_id, rank from podiums where slug like 'c2605-results-%';
select is((select count(*)::int from events where slug like 'c2605-results-%' and status = 'finished'), 2,
  'the results of two events come in at once');
select is(pg_temp.exact('results'), 3::numeric, 'and the scale stays');
delete from results where event_id in (select event_id from podiums where slug like 'c2605-results-%');
select is(pg_temp.exact('results'), 3::numeric, 'as it does when they are removed at once');

-- A result entered before the lock of the event typed in time locks it at once.
grant select on podiums to authenticated;
set local role authenticated;
select set_results(event_id, jsonb_agg(jsonb_build_object('athlete_id', athlete_id, 'rank', rank)))
from podiums where slug = 'c2605-before-early-3' group by event_id;
select is((select lock_at from events where slug = 'c2605-before-early-3'), now(), 'an early result locks its event');
select is(pg_temp.exact('before-early'), 3::numeric, 'and does not take the late first lock over');

-- An import adds a final of last year and one to come, then is undone.
select pg_temp.import('import');
select is(pg_temp.exact('import'), 3::numeric, 'a date of last year imported under way takes nothing over');
select pg_temp.undo_import('import');
select is(pg_temp.exact('import'), 3::numeric, 'nor does its undo');
select pg_temp.import('before-import');
select is(pg_temp.exact('before-import'), 7::numeric, 'before any lock typed in time, an older date imported counts while in place');
select pg_temp.undo_import('before-import');
select is(pg_temp.kept('before-import'), null, 'its import undone, no lock is kept');
select is(pg_temp.exact('before-import'), 3::numeric, 'and the late first lock counts again');

-- 4. By a direct call -------------------------------------------------------------------------------
select pg_temp.move('direct', 1, '-6 hours');
select is(pg_temp.exact('direct'), 5::numeric, 'a late lock typed again after the first one does not count');
update events set lock_typed_at = now() - interval '1 day' where slug = 'c2605-direct-1';
select is(pg_temp.exact('direct'), 5::numeric, 'not even an admin dates it back by a direct call');
select set_config('request.jwt.claims',
  '{"sub":"c2605000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
update events set lock_typed_at = now() - interval '1 day' where slug = 'c2605-direct-1';
select is(pg_temp.exact('direct'), 5::numeric, 'nor does a player');
select throws_ok($$select private.first_lock(id) from competitions where slug = 'c2605-direct'$$, '42501', null,
  'a player does not read the first lock by its function');
reset role;
update events set lock_at = now() - interval '7 hours', lock_typed_at = now() - interval '1 day'
where slug = 'c2605-direct-1';
select is((select lock_typed_at from events where slug = 'c2605-direct-1'), now(),
  'a change of the lock is dated by the database, whatever the request says');

select * from finish();
rollback;
