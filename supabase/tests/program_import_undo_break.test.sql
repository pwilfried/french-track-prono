-- pgTAP (break check v0.67.1, #2466): attacks on the undo of a program import after #2460. The
-- « Annuler » of the Historique leaves a final with a result locked too, an undo never runs twice,
-- a prediction saved before the undo keeps its final, a former lock already passed never closes a
-- final early, a time changed since stays, and nobody but an admin undoes.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('d2466000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2466000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2466000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2466000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2466000-0000-0000-0000-000000000002';

-- Three open finals, three hours ahead: a (a result will come), b (its former lock will have
-- passed), c (an admin changes its time by hand after the import).
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select v.id::uuid, c.id, v.slug, '100 m', 'F', 'final',
       now() + interval '3 hours', now() + interval '3 hours' - interval '5 minutes'
from competitions c,
     (values ('e2466000-0000-0000-0000-0000000000a1', 'brk-undo-a'),
             ('e2466000-0000-0000-0000-0000000000b1', 'brk-undo-b'),
             ('e2466000-0000-0000-0000-0000000000c1', 'brk-undo-c')) as v(id, slug)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select e.id, s.athlete_id
from events e,
     (select athlete_id from entries
      where event_id = (select id from events where slug = 'f-100m')
      order by athlete_id limit 4) s
where e.slug like 'brk-undo-_';

create function pg_temp.athlete(p_event uuid, p_n int) returns uuid
language sql stable as $$
  select athlete_id from entries where event_id = p_event order by athlete_id offset p_n - 1 limit 1
$$;
grant execute on function pg_temp.athlete(uuid, int) to authenticated;

create function pg_temp.import_line() returns uuid
language sql stable as $$
  select id from admin_actions
  where action = 'edit_competition' and payload ->> 'action' = 'import_program'
    and payload ->> 'competition' = 'ultimate-championship-2026'
  order by at desc, payload ->> 'written_at' desc limit 1
$$;
grant execute on function pg_temp.import_line() to authenticated;

-- The player predicts from a league of the competition (#311).
insert into leagues (name, owner_id) values ('Test Joueur', 'd2466000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id, role)
select l.id, l.owner_id, 'owner' from leagues l where l.owner_id = 'd2466000-0000-0000-0000-000000000001';
insert into league_competitions (league_id, competition_id)
select l.id, c.id from leagues l, competitions c
where l.owner_id = 'd2466000-0000-0000-0000-000000000001' and c.slug = 'ultimate-championship-2026';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

-- First import: a one hour ahead, b and c two hours later.
select lives_ok($$select admin_import_program('ultimate-championship-2026', (
    select jsonb_agg(jsonb_build_object(
      'slug', e.slug, 'discipline', '100 m', 'gender', 'F',
      'starts_at', now() + v.start, 'lock_at', now() + v.start - interval '5 minutes', 'move', true,
      'remove', '[]'::jsonb, 'entries', '[]'::jsonb))
    from events e
    join (values ('brk-undo-a', interval '1 hour'), ('brk-undo-b', interval '5 hours'),
                 ('brk-undo-c', interval '5 hours')) as v(slug, start) on v.slug = e.slug), '[]')$$,
  'an admin imports the program that moves three finals');

-- a: the result is entered, which locks it now (#1063).
select lives_ok($$select set_results('e2466000-0000-0000-0000-0000000000a1', jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.athlete('e2466000-0000-0000-0000-0000000000a1', 1), 'rank', 1, 'mark', ''),
    jsonb_build_object('athlete_id', pg_temp.athlete('e2466000-0000-0000-0000-0000000000a1', 2), 'rank', 2, 'mark', ''),
    jsonb_build_object('athlete_id', pg_temp.athlete('e2466000-0000-0000-0000-0000000000a1', 3), 'rank', 3, 'mark', '')))$$,
  'an admin enters the result of the final moved ahead');

-- b: the lock it had before the import has passed since (time is frozen in a transaction: the
-- former lock written in the line is moved back by hand, the append-only guard off for this one
-- update). c: an admin changes its time.
reset role;
alter table admin_actions disable trigger append_only;
update admin_actions
set payload = jsonb_set(payload, '{moved}', (
  select jsonb_agg(case when (m ->> 'event')::uuid = 'e2466000-0000-0000-0000-0000000000b1'
                        then m || jsonb_build_object('starts_at', now() + interval '4 minutes',
                                                     'lock_at', now() - interval '1 minute')
                        else m end)
  from jsonb_array_elements(payload -> 'moved') m))
where id = pg_temp.import_line();
alter table admin_actions enable trigger append_only;
update events set starts_at = now() + interval '6 hours', lock_at = now() + interval '6 hours' - interval '5 minutes'
where slug = 'brk-undo-c';
set local role authenticated;

-- Nobody but an admin undoes, and the private undo is not callable.
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  '42501', null, 'a player cannot click « Tout annuler »');
select throws_ok($$select admin_undo_action(pg_temp.import_line())$$,
  '42501', null, 'a player cannot undo the import from the Historique');
select throws_ok($$select private.undo_program_import(a) from admin_actions a where a.id = pg_temp.import_line()$$,
  '42501', null, 'a player cannot call the private undo');

-- The admin undoes from the Historique, not « Tout annuler ».
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_undo_action(pg_temp.import_line())$$,
  'an admin undoes the import from the Historique');

select is((select (starts_at, lock_at) from events where slug = 'brk-undo-a'),
  (now() + interval '1 hour', now()),
  'the Historique undo leaves the final with a result locked, at the time of the import');
select is((select (starts_at, lock_at) from events where slug = 'brk-undo-b'),
  (now() + interval '5 hours', now() + interval '5 hours' - interval '5 minutes'),
  'a final whose former lock has passed keeps the time of the import, never closed early');
select is((select (starts_at, lock_at) from events where slug = 'brk-undo-c'),
  (now() + interval '6 hours', now() + interval '6 hours' - interval '5 minutes'),
  'a time changed since the import stays');

-- Twice: the same line again, or « Tout annuler » with no import left to undo.
select throws_ok($$select admin_undo_action(pg_temp.import_line())$$,
  'FT069', null, 'the same import cannot be undone twice');
select throws_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  'P0002', null, '« Tout annuler » after the Historique undo finds nothing to undo');

select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
    select 'd2466000-0000-0000-0000-000000000001', e,
           pg_temp.athlete(e, 1), pg_temp.athlete(e, 2), pg_temp.athlete(e, 3)
    from (select 'e2466000-0000-0000-0000-0000000000a1'::uuid as e) x$$,
  'P0001', null, 'a player cannot predict the known podium after the Historique undo');

-- Second import: it creates a final; the player predicts on it before the admin undoes.
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$select admin_import_program('ultimate-championship-2026', jsonb_build_array(
    jsonb_build_object('slug', '', 'new_slug', 'brk-undo-new', 'discipline', '100 m', 'gender', 'X',
      'starts_at', now() + interval '2 hours', 'lock_at', now() + interval '2 hours' - interval '5 minutes',
      'entries', (select jsonb_agg(jsonb_build_object('athlete_id', athlete_id))
                  from entries where event_id = 'e2466000-0000-0000-0000-0000000000b1'))), '[]')$$,
  'an admin imports a program that creates a final');

select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
    select 'd2466000-0000-0000-0000-000000000001', e.id,
           pg_temp.athlete(e.id, 1), pg_temp.athlete(e.id, 2), pg_temp.athlete(e.id, 3)
    from events e where e.slug = 'brk-undo-new'$$,
  'the player predicts on the new final');

select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  'FT070', null, '« Tout annuler » is refused once a player predicted on the new final');
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from predictions p join events e on e.id = p.event_id
           where e.slug = 'brk-undo-new'), 1,
  'the prediction of the player and its final are still there');
select set_config('request.jwt.claims',
  '{"sub":"d2466000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select admin_undo_action(pg_temp.import_line())$$,
  'FT070', null, 'the Historique undo is refused too');

select * from finish();
rollback;
