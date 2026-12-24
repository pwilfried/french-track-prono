-- pgTAP (#2460): « Tout annuler » of a program import never reopens a final. A final the import
-- moved keeps the time of the import once its lock has passed (a result entered, or simply the
-- time), and goes back to its former time only while it is open on both sides.
begin;
select plan(9);

insert into auth.users (id, email) values
  ('d2460000-0000-0000-0000-000000000001', 'player@example.test'),
  ('d2460000-0000-0000-0000-000000000002', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('d2460000-0000-0000-0000-000000000001', 'Joueur', now()),
  ('d2460000-0000-0000-0000-000000000002', 'Admin', now());
update profiles set is_admin = true where id = 'd2460000-0000-0000-0000-000000000002';

-- Three open finals, three hours ahead: a (a result will come), b (its new lock passes), c (open).
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at)
select v.id::uuid, c.id, v.slug, '100 m', 'F', 'final',
       now() + interval '3 hours', now() + interval '3 hours' - interval '5 minutes'
from competitions c,
     (values ('e2460000-0000-0000-0000-0000000000a1', 'undo-import-a'),
             ('e2460000-0000-0000-0000-0000000000b1', 'undo-import-b'),
             ('e2460000-0000-0000-0000-0000000000c1', 'undo-import-c')) as v(id, slug)
where c.slug = 'ultimate-championship-2026';
insert into entries (event_id, athlete_id)
select e.id, s.athlete_id
from events e,
     (select athlete_id from entries
      where event_id = (select id from events where slug = 'f-100m')
      order by athlete_id limit 4) s
where e.slug like 'undo-import-_';

create function pg_temp.athlete(p_event uuid, p_n int) returns uuid
language sql stable as $$
  select athlete_id from entries where event_id = p_event order by athlete_id offset p_n - 1 limit 1
$$;
grant execute on function pg_temp.athlete(uuid, int) to authenticated;

-- The player predicts from a league of the competition (#311).
insert into leagues (name, owner_id) values ('Test Joueur', 'd2460000-0000-0000-0000-000000000001');
insert into league_members (league_id, user_id, role)
select l.id, l.owner_id, 'owner' from leagues l where l.owner_id = 'd2460000-0000-0000-0000-000000000001';
insert into league_competitions (league_id, competition_id)
select l.id, c.id from leagues l, competitions c
where l.owner_id = 'd2460000-0000-0000-0000-000000000001' and c.slug = 'ultimate-championship-2026';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2460000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

-- The PDF moves a and b one hour ahead, c two hours later; the admin takes the new times.
select lives_ok($$select admin_import_program('ultimate-championship-2026', (
    select jsonb_agg(jsonb_build_object(
      'slug', e.slug, 'discipline', '100 m', 'gender', 'F',
      'starts_at', now() + v.start, 'lock_at', now() + v.start - interval '5 minutes', 'move', true,
      'remove', '[]'::jsonb, 'entries', '[]'::jsonb))
    from events e
    join (values ('undo-import-a', interval '1 hour'), ('undo-import-b', interval '1 hour'),
                 ('undo-import-c', interval '5 hours')) as v(slug, start) on v.slug = e.slug), '[]')$$,
  'an admin imports the program that moves three finals');

-- a: the result is entered, which locks it now (#1063).
select lives_ok($$select set_results('e2460000-0000-0000-0000-0000000000a1', jsonb_build_array(
    jsonb_build_object('athlete_id', pg_temp.athlete('e2460000-0000-0000-0000-0000000000a1', 1), 'rank', 1, 'mark', ''),
    jsonb_build_object('athlete_id', pg_temp.athlete('e2460000-0000-0000-0000-0000000000a1', 2), 'rank', 2, 'mark', ''),
    jsonb_build_object('athlete_id', pg_temp.athlete('e2460000-0000-0000-0000-0000000000a1', 3), 'rank', 3, 'mark', '')))$$,
  'an admin enters the result of the final moved ahead');

-- b: its new lock has passed (time is frozen in a transaction: the lock is moved back by hand).
reset role;
update events set lock_at = now() - interval '1 minute' where slug = 'undo-import-b';
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"d2460000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);

select lives_ok($$select admin_undo_program_import('ultimate-championship-2026')$$,
  'an admin undoes the import');

select is((select lock_at from events where slug = 'undo-import-a'), now(),
  'the final with a result stays locked');
select is((select starts_at from events where slug = 'undo-import-a'), now() + interval '1 hour',
  'the final with a result keeps the time of the import');
select is((select lock_at from events where slug = 'undo-import-b'), now() - interval '1 minute',
  'a final whose new lock has passed stays locked, without a result');
select is((select (starts_at, lock_at) from events where slug = 'undo-import-c'),
  (now() + interval '3 hours', now() + interval '3 hours' - interval '5 minutes'),
  'a final open on both sides gets its former time back');

select set_config('request.jwt.claims',
  '{"sub":"d2460000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
    select 'd2460000-0000-0000-0000-000000000001', e,
           pg_temp.athlete(e, 1), pg_temp.athlete(e, 2), pg_temp.athlete(e, 3)
    from (select 'e2460000-0000-0000-0000-0000000000a1'::uuid as e) x$$,
  'P0001', null, 'a player cannot predict the known podium after the undo');
select throws_ok($$insert into predictions (user_id, event_id, p1, p2, p3)
    select 'd2460000-0000-0000-0000-000000000001', e,
           pg_temp.athlete(e, 1), pg_temp.athlete(e, 2), pg_temp.athlete(e, 3)
    from (select 'e2460000-0000-0000-0000-0000000000b1'::uuid as e) x$$,
  'P0001', null, 'a player cannot predict a final whose lock had passed after the undo');

select * from finish();
rollback;
