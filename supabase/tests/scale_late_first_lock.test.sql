-- pgTAP: a first event typed once its time was over, and left as is, keeps the scale of its lock to
-- the end (#2604); corrected or deleted, it leaves its place to the first lock typed in time.
-- Rolled back at the end.
begin;
select plan(17);

insert into auth.users (id, email) values ('c2604000-0000-0000-0000-000000000001', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2604000-0000-0000-0000-000000000001', 'AdminTardif', now(), true);

-- « exact_slot »: 7 long ago, 3 four hours ago, 9 two hours ago.
delete from scale_versions where key = 'exact_slot';
insert into scale_versions (key, value, saved_at) values
  ('exact_slot', 7, now() - interval '400 days'),
  ('exact_slot', 3, now() - interval '4 hours'),
  ('exact_slot', 9, now() - interval '2 hours');

-- Each one: 100 m locked 3 hours ago, typed 10 minutes later; 200 m locked 1 hour ago, typed in
-- time; 300 m to come.
insert into competitions (slug, name, starts_on, ends_on, is_draft)
select 't2604-' || s, s, current_date - 1, current_date + 12, s = 'draft'
from unnest(array['moved', 'result', 'corrected', 'deleted', 'put-off', 'older', 'draft']) s;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at)
select c.id, c.slug || '-' || e.n, e.n || '00 m', 'F', now() + e.at, now() + e.at
from competitions c, (values (1, interval '-3 hours'), (2, '-1 hour'), (3, '1 day')) as e (n, at)
where c.slug like 't2604-%';
update events set lock_typed_at = now() - interval '170 minutes' where slug like 't2604-%-1';
update events set lock_typed_late = false where slug like 't2604-%-2';
update competitions set first_lock_at = null where slug like 't2604-%';

create function pg_temp.exact(p_slug text) returns numeric language sql as
  $$select value from competition_scale('t2604-' || p_slug) where key = 'exact_slot'$$;
create function pg_temp.kept(p_slug text) returns timestamptz language sql as
  $$select first_lock_at from competitions where slug = 't2604-' || p_slug$$;
create function pg_temp.move(p_slug text, p_n int, p_at interval) returns void language sql as $$
  select admin_update_event(format('t2604-%s-%s', p_slug, p_n), 'final', now() + p_at, now() + p_at,
                            true, 'Erreur')$$;
grant execute on function pg_temp.exact(text), pg_temp.kept(text),
  pg_temp.move(text, int, interval) to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c2604000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);

-- 1. The late lock is left as is -------------------------------------------------------------------
select is(pg_temp.exact('moved'), 3::numeric, 'the competition has the scale of its late first lock');
select pg_temp.move('moved', 3, '25 hours');
select is(pg_temp.exact('moved'), 3::numeric, 'and keeps it when another event moves');

reset role;
insert into athletes (id, slug, name, country_code, gender)
select format('c2604000-0000-0000-0001-00000000000%s', n)::uuid, 't2604-' || n, 'Athlete ' || n, 'FRA', 'F'
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a where e.slug = 't2604-result-1' and a.slug like 't2604-%';
insert into results (event_id, athlete_id, rank)
select e.id, a.id, right(a.slug, 1)::int from events e, athletes a
where e.slug = 't2604-result-1' and a.slug like 't2604-%';
select is((select status from events where slug = 't2604-result-1'), 'finished', 'a result comes in');
select is(pg_temp.exact('result'), 3::numeric, 'and the scale stays');
set local role authenticated;

-- 2. The late lock is corrected or deleted ----------------------------------------------------------
select pg_temp.move('corrected', 1, '10 days');
select is(pg_temp.kept('corrected'), now() - interval '1 hour',
  'the late lock corrected: the first one typed in time is kept');
select is(pg_temp.exact('corrected'), 9::numeric, 'with its scale');
select pg_temp.move('deleted', 3, '25 hours');
select admin_delete_event('t2604-deleted-1');
select is(pg_temp.kept('deleted'), now() - interval '1 hour', 'the same when it is deleted later');
select is(pg_temp.exact('deleted'), 9::numeric, 'with its scale too');

-- The event typed in time is put off while the late one is still there: its lock was lived.
select pg_temp.move('put-off', 2, '10 days');
select is(pg_temp.exact('put-off'), 3::numeric, 'the event typed in time put off: the scale stays');
select pg_temp.move('put-off', 1, '10 days');
select is(pg_temp.kept('put-off'), now() - interval '1 hour',
  'the late lock corrected then: the one typed in time is not lost');
select is(pg_temp.exact('put-off'), 9::numeric, 'and gives its scale');

-- 3. A late lock written after the first one typed in time ------------------------------------------
select admin_add_event('t2604-older', 't2604-older-4', '400 m', 'F', 'final',
  now() - interval '5 hours', now() - interval '5 hours');
select is(pg_temp.exact('older'), 3::numeric, 'an older event added late takes nothing over');
select pg_temp.move('older', 1, '-6 hours');
select is(pg_temp.exact('older'), 9::numeric,
  'nor does the late lock typed again: the first one typed in time counts');

-- In a draft no lock is kept: its events alone tell the same.
select admin_add_event('t2604-draft', 't2604-draft-4', '400 m', 'F', 'final',
  now() - interval '5 hours', now() - interval '5 hours');
select is(pg_temp.kept('draft'), null, 'a draft keeps no lock');
select admin_publish_competition('t2604-draft');
select is(pg_temp.exact('draft'), 3::numeric, 'a draft, once published, has the scale of its late first lock');
select pg_temp.move('draft', 3, '25 hours');
select is(pg_temp.exact('draft'), 3::numeric, 'and keeps it');

-- The time a lock was typed is written by the database, whatever the request says.
reset role;
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at, lock_typed_at)
select id, 't2604-older-5', '800 m', 'F', now() - interval '7 hours', now() - interval '7 hours',
       now() - interval '7 hours'
from competitions where slug = 't2604-older';
select is((select lock_typed_at from events where slug = 't2604-older-5'), now(),
  'an event does not say by itself when its lock was typed');

select * from finish();
rollback;
