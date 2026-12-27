-- pgTAP: the attacks of the v0.69.3 break check (#2566) the database pushes back, on its only fix: a
-- lock typed once its time was over is never kept as the first lock of a competition (#2565). What
-- scale_mistyped_date.test.sql already replays is not here. Rolled back at the end.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('c2566000-0000-0000-0000-000000000001', 'casse693-1@example.test'),
  ('c2566000-0000-0000-0000-000000000002', 'casse693-2@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2566000-0000-0000-0000-000000000001', 'Casse693 1', now(), true),
  ('c2566000-0000-0000-0000-000000000002', 'Casse693 2', now(), false);
create temp table lines (name text primary key, id uuid);
grant all on lines to authenticated;

insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 'c2566-' || s, s, current_date + 10, current_date + 12, s = 'draft'
from unnest(array['shift', 'both', 'bulk', 'import', 'draft', 'lived', 'after', 'player']) s;
-- « exact_slot »: 3 long ago, 9 two hours ago, 6 now.
delete from scale_versions where key = 'exact_slot';
insert into scale_versions (key, value, saved_at) values
  ('exact_slot', 3, now() - interval '400 days'),
  ('exact_slot', 9, now() - interval '2 hours'),
  ('exact_slot', 6, now());

create function pg_temp.exact(p_slug text) returns numeric language sql as
  $$select value from competition_scale('c2566-' || p_slug) where key = 'exact_slot'$$;
create function pg_temp.kept(p_slug text) returns timestamptz language sql as
  $$select first_lock_at from competitions where slug = 'c2566-' || p_slug$$;
create function pg_temp.add(p_slug text, p_n int, p_at interval) returns void language sql as $$
  select admin_add_event('c2566-' || p_slug, format('c2566-%s-%s', p_slug, p_n), p_n || '00 m', 'F',
                         'final', now() + p_at, now() + p_at)$$;
create function pg_temp.move(p_slug text, p_n int, p_at interval) returns void language sql as $$
  select admin_update_event(format('c2566-%s-%s', p_slug, p_n), 'final', now() + p_at, now() + p_at,
                            true, 'Erreur')$$;
-- As if this event, now locked, had been typed before its lock: time alone has passed since.
create function pg_temp.in_time(p_slug text, p_n int) returns void
language sql security definer as $$
  update events set lock_typed_late = false where slug = format('c2566-%s-%s', p_slug, p_n);
  update competitions set first_lock_at = null where slug = 'c2566-' || p_slug$$;
grant execute on function pg_temp.exact(text), pg_temp.kept(text), pg_temp.in_time(text, int),
  pg_temp.add(text, int, interval), pg_temp.move(text, int, interval) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2566000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- 1. Before the real first lock -------------------------------------------------------------------
-- The whole competition moved a year back by mistake: every event in the same request.
select pg_temp.add('shift', 1, '10 days');
select pg_temp.add('shift', 2, '11 days');
select admin_shift_competition_events('c2566-shift', -365);
select pg_temp.move('shift', 1, '10 days');
select is(pg_temp.kept('shift'), null, 'a whole competition moved to the past: no lock is kept');
select pg_temp.move('shift', 2, '11 days');
select is(pg_temp.kept('shift'), null, 'nor once its last event is corrected');
select is(pg_temp.exact('shift'), 6::numeric, 'and the scale in force counts');

-- Two mistyped dates: one corrected, the other deleted.
select pg_temp.add('both', 1, '-355 days');
select pg_temp.add('both', 2, '-354 days');
select pg_temp.move('both', 1, '10 days');
select admin_delete_event('c2566-both-2');
select is(pg_temp.kept('both'), null, 'two mistyped dates, corrected then deleted, are not kept');
select is(pg_temp.exact('both'), 6::numeric, 'and the scale in force counts then too');

-- An event to come, moved to the past by an import that is then undone, and corrected by hand.
select pg_temp.add('import', 1, '10 days');
select admin_import_program('c2566-import', jsonb_build_array(
  jsonb_build_object('slug', 'c2566-import-1', 'new_slug', 'c2566-import-1', 'discipline', '100 m',
    'gender', 'F', 'starts_at', now() - interval '355 days', 'lock_at', now() - interval '355 days',
    'entries', '[]'::jsonb),
  jsonb_build_object('new_slug', 'c2566-import-2', 'discipline', '200 m',
    'gender', 'F', 'starts_at', now() - interval '354 days', 'lock_at', now() - interval '354 days',
    'entries', '[]'::jsonb)), '[]');
insert into lines select 'import', id from admin_actions
where payload ->> 'action' = 'import_program' and payload ->> 'competition' = 'c2566-import';
select lives_ok($$select admin_undo_action((select id from lines where name = 'import'))$$,
  'an import of several mistyped events is undone');
select pg_temp.move('import', 1, '10 days');
select is(pg_temp.kept('import'), null, 'no date of the import is kept');
select is(pg_temp.exact('import'), 6::numeric, 'and the scale in force counts after the undo');

-- Mistyped in the draft, published, then corrected.
select pg_temp.add('draft', 1, '-355 days');
select admin_publish_competition('c2566-draft');
select pg_temp.move('draft', 1, '10 days');
select is(pg_temp.kept('draft'), null, 'a date mistyped in the draft, corrected once published, is not kept');

-- 2. After the real first lock, 3 hours ago --------------------------------------------------------
-- One request corrects the mistyped event and puts off the one that did lock.
select pg_temp.add('bulk', 1, '-355 days');
select pg_temp.add('bulk', 2, '-3 hours');
select pg_temp.in_time('bulk', 2);
reset role;
update events set starts_at = now() + interval '10 days', lock_at = now() + interval '10 days'
where slug like 'c2566-bulk-%';
set local role authenticated;
select is(pg_temp.kept('bulk'), now() - interval '3 hours',
  'both moved in one request: the lock players lived is kept, not the mistyped one');
select is(pg_temp.exact('bulk'), 3::numeric, 'with its scale');

-- The first event locked in time, then its own lock is typed again, in the past.
select pg_temp.add('lived', 1, '-3 hours');
select pg_temp.in_time('lived', 1);
select pg_temp.move('lived', 1, '-1 hour');
select is(pg_temp.kept('lived'), now() - interval '3 hours', 'a lock typed again in the past: the first one is kept');
select pg_temp.move('lived', 1, '10 days');
select admin_delete_event('c2566-lived-1');
select is(pg_temp.exact('lived'), 3::numeric, 'put off then deleted: the scale does not move');

-- A mistyped event comes and goes after the real first lock.
select pg_temp.add('after', 1, '-3 hours');
select pg_temp.in_time('after', 1);
select pg_temp.add('after', 2, '-355 days');
select is(pg_temp.kept('after'), now() - interval '3 hours', 'an older event added late takes nothing over');
select pg_temp.move('after', 2, '10 days');
select admin_delete_event('c2566-after-1');
select is(pg_temp.exact('after'), 3::numeric, 'nor its correction, nor the first event deleted');

-- 3. By a direct call -------------------------------------------------------------------------------
select pg_temp.add('player', 1, '-3 hours');
update events set lock_typed_late = false where slug = 'c2566-player-1';
select ok((select lock_typed_late from events where slug = 'c2566-player-1'),
  'not even an admin says by a direct call that a lock was typed in time');
select set_config('request.jwt.claims',
  '{"sub":"c2566000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}', true);
update events set lock_typed_late = false where slug = 'c2566-player-1';
select ok((select lock_typed_late from events where slug = 'c2566-player-1'), 'nor does a player');
select throws_ok($$select pg_temp.move('player', 1, '10 days')$$, '42501', null,
  'a player does not correct a date');
reset role;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, lock_typed_late)
select id, 'c2566-player-2', '200 m', 'F', now() - interval '1 day', now() - interval '1 day', false
from competitions where slug = 'c2566-player';
select ok((select lock_typed_late from events where slug = 'c2566-player-2'),
  'a past lock inserted as typed in time is still typed late');
update events set lock_at = now() - interval '2 days', lock_typed_late = false
where slug = 'c2566-player-2';
select ok((select lock_typed_late from events where slug = 'c2566-player-2'),
  'nor does a change of the lock say so');

select * from finish();
rollback;
