-- pgTAP (#3191): an athlete taken off a final by the programme PDF has left it like one taken off by
-- the start list: qualifying the round again does not put them back, another import does, and the
-- undo of an import gives back the start list and the withdrawals it found. Rolled back at the end.
begin;
create extension if not exists pgrowlocks with schema extensions;
select plan(21);

create function pg_temp.a(n int) returns uuid language sql immutable as $$
  select ('b3191000-0000-0000-0000-00000000000' || n)::uuid
$$;
create function pg_temp.e(p_slug text) returns uuid language sql stable security definer as $$
  select id from public.events where slug = 'pdf3191-' || p_slug
$$;
-- The PDF of one final: who it adds, who the admin takes off.
create function pg_temp.import(p_slug text, p_add int[], p_remove int[]) returns jsonb language sql as $$
  select admin_import_program('pdf3191', jsonb_build_array(jsonb_build_object(
    'slug', 'pdf3191-' || p_slug, 'discipline', e.discipline, 'gender', 'F',
    'starts_at', e.starts_at, 'lock_at', e.lock_at,
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('athlete_id', pg_temp.a(n))), '[]') from unnest(p_add) n),
    'remove', (select coalesce(jsonb_agg(pg_temp.a(n)), '[]') from unnest(p_remove) n))), '[]')
  from events e where e.slug = 'pdf3191-' || p_slug
$$;
-- Who players see in a final, by number, and who left it.
create function pg_temp.finalists(p_slug text) returns int[] language sql stable security definer as $$
  select array_agg(right(en.athlete_id::text, 1)::int order by en.athlete_id)
  from public.entries en where en.event_id = pg_temp.e(p_slug)
    and not exists (select 1 from public.entry_withdrawals w
                    where w.event_id = en.event_id and w.athlete_id = en.athlete_id)
$$;
create function pg_temp.withdrawn(p_slug text) returns int[] language sql stable security definer as $$
  select coalesce(array_agg(right(athlete_id::text, 1)::int order by athlete_id), '{}')
  from public.entry_withdrawals where event_id = pg_temp.e(p_slug)
$$;
grant execute on function pg_temp.a(int), pg_temp.e(text), pg_temp.import(text, int[], int[]),
  pg_temp.finalists(text), pg_temp.withdrawn(text) to authenticated;

insert into auth.users (id, email) values ('a3191000-0000-0000-0000-000000000009', 'pdf3191@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('a3191000-0000-0000-0000-000000000009', 'Pdfadmin3191', now(), true);
insert into athletes (id, slug, name, country_code, gender)
select pg_temp.a(n), 'pdf3191-' || n, 'Programme ' || n, 'FRA', 'F' from generate_series(1, 5) n;
insert into competitions (slug, name, starts_on, ends_on, odds_enabled)
select 'pdf3191', 'Programme', d - 1, d + 2, false
from (select (now() at time zone 'Europe/Paris')::date as d) t;
insert into events (competition_id, slug, discipline, gender, round, starts_at, lock_at)
select c.id, 'pdf3191-' || x.slug, x.discipline, 'F', x.round, x.at, x.at
from (values ('semi', '100 m', 'semi', now() - interval '3 hours'),
             ('final', '100 m', 'final', now() + interval '1 day'),
             -- No round leads to these three: a Manager express evening.
             ('express', '200 m', 'final', now() + interval '1 day'),
             ('express2', '400 m', 'final', now() + interval '1 day'),
             ('express3', '800 m', 'final', now() + interval '1 day')) as x(slug, discipline, round, at),
  competitions c where c.slug = 'pdf3191';
insert into entries (event_id, athlete_id)
select pg_temp.e(s), pg_temp.a(n) from unnest(array['semi', 'express', 'express2', 'express3']) s, generate_series(1, 4) n;
insert into results (event_id, athlete_id, rank) select pg_temp.e('semi'), pg_temp.a(n), n from generate_series(1, 4) n;

insert into express_evenings (id, competition_id)
select 'c3191000-0000-0000-0000-000000000001', id from competitions where slug = 'pdf3191';
insert into express_events (evening_id, event_id, position)
select 'c3191000-0000-0000-0000-000000000001', pg_temp.e(s), i
from unnest(array['express', 'express2', 'express3']) with ordinality as x(s, i);
insert into express_prices (evening_id, event_id, athlete_id, price)
select 'c3191000-0000-0000-0000-000000000001', pg_temp.e(s), pg_temp.a(n), 5
from unnest(array['express', 'express2', 'express3']) s, generate_series(1, 4) n;
update express_evenings set lock_at = now() + interval '1 day', published_at = now()
where id = 'c3191000-0000-0000-0000-000000000001';

-- The events locked « for update » when the athletes who qualify are written. The race itself needs
-- two sessions: an admin taking somebody off holds this lock until their withdrawal can be read.
create temp table locked_events (slug text);
create function pg_temp.note_locks() returns trigger language plpgsql security definer as $$
begin
  insert into locked_events
  select e.slug from public.events e
  join extensions.pgrowlocks('public.events') l on l.locked_row = e.ctid
  where 'For Update' = any (l.modes);
  return null;
end $$;
create trigger note_locks before insert on entries for each statement execute function pg_temp.note_locks();

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a3191000-0000-0000-0000-000000000009","role":"authenticated","aal":"aal2"}', true);
select is(promote_to_next_round(pg_temp.e('semi'), 3), 3, 'the first three qualify');
reset role;
select ok(exists (select 1 from locked_events where slug = 'pdf3191-final'),
  'the final is locked before anybody is written in it');
drop trigger note_locks on entries;
set local role authenticated;

-- Taken off by the PDF.
select lives_ok($$select pg_temp.import('final', '{}', '{3}')$$, 'the PDF takes the third off the final');
select is(promote_to_next_round(pg_temp.e('semi'), 3), 0, 'qualifying the round again does not put her back');
select is(pg_temp.finalists('final'), '{1,2}'::int[], 'she is not back in the final');
select admin_undo_program_import('pdf3191');
select is(pg_temp.finalists('final'), '{1,2,3}'::int[], 'undoing the import puts her back');
select is(pg_temp.withdrawn('final'), '{}'::int[], 'and she has not left any more');

-- An athlete the PDF names but who was not on the list has not left it.
select pg_temp.import('final', '{}', '{4}');
select is(promote_to_next_round(pg_temp.e('semi'), 4), 1, 'an athlete never on the list still qualifies');

-- Put back by a PDF, then that import undone.
select pg_temp.import('final', '{}', '{4}');
select pg_temp.import('final', '{4}', '{}');
select is(pg_temp.finalists('final'), '{1,2,3,4}'::int[], 'another PDF puts an athlete taken off back');
select is(pg_temp.withdrawn('final'), '{}'::int[], 'her withdrawal goes');
select admin_undo_program_import('pdf3191');
select is(pg_temp.withdrawn('final'), '{4}'::int[], 'undoing that import gives her withdrawal back');
select is(promote_to_next_round(pg_temp.e('semi'), 4), 0, 'so qualifying again still leaves her out');

-- A published Manager express evening keeps the entry of who leaves.
select pg_temp.import('express', '{}', '{2}');
select is(pg_temp.withdrawn('express'), '{2}'::int[], 'an athlete of a published evening leaves by the PDF too');
select pg_temp.import('express', '{2}', '{}');
select is(pg_temp.finalists('express'), '{1,2,3,4}'::int[], 'a PDF puts her back in the final');
select is((select count(*)::int from event_performances where event_id = pg_temp.e('express')), 0,
  'she is no longer a non-starter');
select admin_undo_program_import('pdf3191');
select is(pg_temp.withdrawn('express'), '{2}'::int[], 'undoing it takes her off again');
select is((select status::text from event_performances
           where event_id = pg_temp.e('express') and athlete_id = pg_temp.a(2)), 'dns', 'as a non-starter');
-- Taken off a second time, she had already left: this import took nobody off.
select pg_temp.import('express', '{}', '{2}');
select admin_undo_program_import('pdf3191');
select is(pg_temp.withdrawn('express'), '{2}'::int[], 'undoing an import that took nobody off changes nothing');
select pg_temp.import('express', '{}', '{3}');
select admin_undo_program_import('pdf3191');
select is(pg_temp.finalists('express'), '{1,3,4}'::int[], 'undoing the import that took one off puts her back');

-- No round, no evening, no prediction: a correction leaves no trace.
select pg_temp.import('express2', '{5}', '{}');
select pg_temp.import('express2', '{}', '{5}');
select is(pg_temp.withdrawn('express2'), '{}'::int[], 'a list only corrected keeps no withdrawal');

-- The rule itself is not callable from the API.
select ok(not has_function_privilege('authenticated', 'private.keep_withdrawals(uuid,uuid[])', 'execute')
      and not has_function_privilege('anon', 'private.keep_withdrawals(uuid,uuid[])', 'execute'),
  'only the database keeps withdrawals');

select * from finish();
rollback;
