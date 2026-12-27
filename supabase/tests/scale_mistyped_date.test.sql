-- pgTAP: a lock typed once its time was over is never kept as the first lock of a competition
-- (#2565): the mistyped date once corrected, the scale in force counts again. Rolled back at the end.
begin;
select plan(15);

insert into auth.users (id, email) values ('c2565000-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2565000-0000-0000-0000-000000000001', 'AdminDate', now(), true);

insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 't2565-' || s, s, current_date + 10, current_date + 12, s = 'draft'
from unnest(array['moved', 'import', 'deleted', 'other', 'result', 'draft']) s;
delete from scale_versions where key = 'exact_slot';
insert into scale_versions (key, value, saved_at) values
  ('exact_slot', 3, now() - interval '400 days'),
  ('exact_slot', 9, now() - interval '100 days'),
  ('exact_slot', 6, now());

create function pg_temp.exact(p_slug text) returns numeric language sql as
  $$select value from competition_scale('t2565-' || p_slug) where key = 'exact_slot'$$;
create function pg_temp.kept(p_slug text) returns timestamptz language sql as
  $$select first_lock_at from competitions where slug = 't2565-' || p_slug$$;
create function pg_temp.add(p_slug text, p_n int, p_at timestamptz) returns text language sql as $$
  select admin_add_event('t2565-' || p_slug, format('t2565-%s-%s', p_slug, p_n), p_n || '00 m', 'F',
                         'final', p_at, p_at)::text$$;
create function pg_temp.move(p_slug text, p_n int, p_at timestamptz) returns void language sql as $$
  select admin_update_event(format('t2565-%s-%s', p_slug, p_n), 'final', p_at, p_at, true, 'Erreur')$$;
grant execute on function pg_temp.exact(text), pg_temp.kept(text),
  pg_temp.add(text, int, timestamptz), pg_temp.move(text, int, timestamptz) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2565000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- The date of last year, then the right one.
select pg_temp.add('moved', 1, now() - interval '355 days');
select pg_temp.move('moved', 1, now() - interval '354 days');
select pg_temp.move('moved', 1, now() + interval '10 days');
select is(pg_temp.kept('moved'), null, 'a mistyped date, once corrected, is not kept');
select is(pg_temp.exact('moved'), 6::numeric, 'the competition takes the scale in force');

select admin_import_program('t2565-import', jsonb_build_array(jsonb_build_object(
  'new_slug', 't2565-import-1', 'discipline', '200 m', 'gender', 'F',
  'starts_at', now() - interval '355 days', 'lock_at', now() - interval '355 days',
  'entries', '[]'::jsonb)), '[]');
select lives_ok($$select admin_undo_action((select id from admin_actions
  where payload ->> 'action' = 'import_program' and payload ->> 'competition' = 't2565-import'))$$,
  'a mistyped import is undone');
select is(pg_temp.kept('import'), null, 'its date is not kept');
select is(pg_temp.exact('import'), 6::numeric, 'and the scale in force counts');

select pg_temp.add('deleted', 1, now() - interval '355 days');
select pg_temp.add('deleted', 2, now() + interval '10 days');
select is(pg_temp.kept('deleted'), null, 'nor when another event is added');
select admin_delete_event('t2565-deleted-1');
select is(pg_temp.kept('deleted'), null, 'nor when the mistyped event is deleted');
select is(pg_temp.exact('deleted'), 6::numeric, 'and the scale in force counts then too');

-- Another event of the same competition did lock, 3 hours ago, typed in time.
select pg_temp.add('other', 1, now() - interval '355 days');
select pg_temp.add('other', 2, now() - interval '3 hours');
reset role;
update events set lock_typed_late = false where slug = 't2565-other-2';
set local role authenticated;
select pg_temp.move('other', 1, now() + interval '10 days');
select is(pg_temp.kept('other'), now() - interval '3 hours',
  'the lock typed in time is kept, not the mistyped one');
select is(pg_temp.exact('other'), 9::numeric, 'with its scale');

-- A result entered early locks its event at once (`lock_event_on_result`): players live that lock.
select pg_temp.add('result', 1, now() + interval '10 days');
reset role;
update events set lock_at = now() where slug = 't2565-result-1';
update events set lock_at = now() + interval '1 day' where slug = 't2565-result-1';
select is(pg_temp.kept('result'), now(), 'a lock set at this very moment is kept');

-- Typed in time, then only its round changes: the lock is not typed again.
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select id, 't2565-draft-1', '100 m', 'F', now() - interval '3 hours', now() - interval '3 hours'
from competitions where slug = 't2565-draft';
select ok((select lock_typed_late from events where slug = 't2565-draft-1'), 'a past lock is typed late');
update events set lock_typed_late = false where slug = 't2565-draft-1';
update events set round = 'semi', lock_at = lock_at where slug = 't2565-draft-1';
select ok(not (select lock_typed_late from events where slug = 't2565-draft-1'),
  'the same lock written again stays typed in time');
update events set lock_at = now() + interval '1 day', starts_at = now() + interval '1 day'
where slug = 't2565-draft-1';
select ok(not (select lock_typed_late from events where slug = 't2565-draft-1'),
  'nor is a lock to come late');

select ok(not has_function_privilege('authenticated', 'private.mark_late_lock()', 'execute')
          and not has_function_privilege('anon', 'private.mark_late_lock()', 'execute'),
  'players do not call mark_late_lock');

select * from finish();
rollback;
