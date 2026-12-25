-- pgTAP (#2473): the undo of a program import locks what it is about to delete before it looks for
-- predictions and results, so one saved meanwhile is seen and never deleted in silence. The race
-- itself needs two sessions; here, the row locks held when the first delete starts, and the refusal.
begin;
create extension if not exists pgrowlocks with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('d2473000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2473000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2473000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2473000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2473000-0000-0000-0000-000000000002';
insert into leagues (name, owner_id) values ('Test Joueur', 'd2473000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id, role)
select l.id, l.owner_id, 'owner' from leagues l where l.owner_id = 'd2473000-0000-0000-0000-000000000001';
insert into league_competitions (league_id, competition_id)
select l.id, c.id from leagues l, competitions c
where l.owner_id = 'd2473000-0000-0000-0000-000000000001' and c.slug = 'ultimate-championship-2026';

insert into athletes (id, slug, name, country_code, gender)
select ('a2473000-0000-0000-0000-00000000000' || n)::uuid, 'undo-race-' || n, 'Undo Race ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
-- An open final with three athletes: the import adds the fourth. Its twin has the four already.
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select v.id::uuid, c.id, v.slug, '100 m', 'F', 'final',
       now() + interval '3 hours', now() + interval '3 hours' - interval '5 minutes'
from competitions c,
     (values ('e2473000-0000-0000-0000-0000000000a1', 'undo-race-old'),
             ('e2473000-0000-0000-0000-0000000000b1', 'undo-race-twin')) as v(id, slug)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select 'e2473000-0000-0000-0000-0000000000a1', ('a2473000-0000-0000-0000-00000000000' || n)::uuid
from generate_series(1, 3) n;
insert into entries (event_id, athlete_id)
select 'e2473000-0000-0000-0000-0000000000b1', ('a2473000-0000-0000-0000-00000000000' || n)::uuid
from generate_series(1, 4) n;

-- The rows locked « for update » when the undo starts to delete.
create temp table locked_rows (name text);
create function pg_temp.note_locks() returns trigger language plpgsql security definer as $$
begin
  insert into locked_rows
  select e.slug from events e join extensions.pgrowlocks('public.events') l on l.locked_row = e.ctid
  where 'For Update' = any (l.modes)
  union all
  select e.slug || ' / ' || a.slug from entries en
  join extensions.pgrowlocks('public.entries') l on l.locked_row = en.ctid
  join events e on e.id = en.event_id
  join athletes a on a.id = en.athlete_id
  where 'For Update' = any (l.modes);
  return null;
end $$;
create trigger note_locks before delete on entries for each statement
  when (pg_trigger_depth() = 0) execute function pg_temp.note_locks();

create function pg_temp.program() returns jsonb language sql stable as $$
  select jsonb_build_array(
    jsonb_build_object('slug', 'undo-race-old', 'discipline', '100 m', 'gender', 'F',
      'starts_at', now() + interval '3 hours', 'lock_at', now() + interval '3 hours' - interval '5 minutes',
      'entries', jsonb_build_array(
        jsonb_build_object('athlete_id', 'a2473000-0000-0000-0000-000000000004'))),
    jsonb_build_object('slug', '', 'new_slug', 'undo-race-new', 'discipline', '100 m', 'gender', 'X',
      'starts_at', now() + interval '2 hours', 'lock_at', now() + interval '2 hours' - interval '5 minutes',
      'entries', jsonb_build_array(
        jsonb_build_object('athlete_id', 'a2473000-0000-0000-0000-000000000001'))))
$$;
grant execute on function pg_temp.program() to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2473000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_import_program('ultimate-championship-2026', pg_temp.program(), '[]')$$,
  'an admin imports a program that creates a final and adds an athlete to another');
-- The import locked « old » itself, and a test is one transaction: that lock would hide a missing
-- one. Its line names the twin instead, which the import never touched (append-only guard off).
reset role;
alter table admin_actions disable trigger append_only;
update admin_actions
set payload = replace(payload::text, 'e2473000-0000-0000-0000-0000000000a1',
                      'e2473000-0000-0000-0000-0000000000b1')::jsonb
where admin_id = 'd2473000-0000-0000-0000-000000000002' and payload ->> 'action' = 'import_program';
alter table admin_actions enable trigger append_only;
delete from entries where event_id = 'e2473000-0000-0000-0000-0000000000a1'
  and athlete_id = 'a2473000-0000-0000-0000-000000000004';
truncate locked_rows;
set local role authenticated;
select lives_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  'an admin undoes it while nobody predicted');
reset role;
select ok(exists (select 1 from locked_rows where name = 'undo-race-new'),
  'the undo locks the final the import created before it deletes anything');
select ok(exists (select 1 from locked_rows where name = 'undo-race-twin'),
  'the undo locks the final the import added an athlete to');
select ok(exists (select 1 from locked_rows where name = 'undo-race-twin / undo-race-4'),
  'the undo locks the added athlete: a changed prediction locks only that row, not its final');

-- A player who already predicted changes their podium for the athlete a new import added.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2473000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
insert into predictions (user_id, event_id, p1, p2, p3) values
  ('d2473000-0000-0000-0000-000000000001', 'e2473000-0000-0000-0000-0000000000a1',
   'a2473000-0000-0000-0000-000000000001', 'a2473000-0000-0000-0000-000000000002',
   'a2473000-0000-0000-0000-000000000003');
select set_config('request.jwt.claims',
  '{"sub":"d2473000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_import_program('ultimate-championship-2026', pg_temp.program(), '[]')$$,
  'an admin imports the program again');
select set_config('request.jwt.claims',
  '{"sub":"d2473000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
update predictions set p1 = 'a2473000-0000-0000-0000-000000000004'
where user_id = 'd2473000-0000-0000-0000-000000000001';
select set_config('request.jwt.claims',
  '{"sub":"d2473000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  'FT070', null, 'the undo is refused once a prediction names the added athlete');
reset role;
select is((select p1 from predictions where user_id = 'd2473000-0000-0000-0000-000000000001'),
  'a2473000-0000-0000-0000-000000000004'::uuid, 'the prediction stays as the player saved it');
select is((select count(*)::int from events where slug in ('undo-race-old', 'undo-race-new')), 2,
  'both finals stay');

select * from finish();
rollback;
