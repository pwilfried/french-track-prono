-- pgTAP: the plausible marks of a discipline (#2379): one source, in the database, set by an admin
-- only, counting at once, suggested from the marks on file; and the end of a discipline never used.
-- Rolled back at the end.
begin;
select plan(54);

insert into auth.users (id, email) values
  ('c2379000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('c2379000-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c2379000-0000-0000-0000-000000000001', 'AdminBornes', now(), true),
  ('c2379000-0000-0000-0000-000000000002', 'JoueurBornes', now(), false);

create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', p_user), true)$$;
grant execute on function pg_temp.act_as(text) to authenticated;
create function pg_temp.bounds(p_name text) returns text language sql as $$
  select trim_scale(mark_min) || '-' || trim_scale(mark_max) from disciplines where name = p_name$$;
grant execute on function pg_temp.bounds(text) to anon, authenticated;
create temp table lines (name text primary key, id uuid);
grant all on lines to authenticated;

-- The first values: the ones of the code so far, else the ones of the family.
select is(pg_temp.bounds('400 m haies'), '44-70', 'a known discipline keeps its own bounds');
select is(pg_temp.bounds('Mile'), '90-900', 'another one keeps the bounds of its family');
insert into disciplines (name, family, unit, lower_is_better, tolerance) values
  ('T2379 haies', 'hurdles', 'time', true, 0.05),
  ('T2379 autre', 'hurdles', 'time', true, 0.05),
  ('T2379 libre', 'throws', 'distance', false, 0.05);
select is(pg_temp.bounds('T2379 haies'), '6-90', 'a new discipline starts with the bounds of its family');

-- A coming event with four athletes, and one of two months ago.
insert into athletes (id, slug, name, country_code, gender)
select ('c2379000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 't2379-' || n,
       'Athlete ' || n, 'FRA', 'F'
from generate_series(1, 4) n;
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c2379000-0000-0000-0000-00000000000a', 't2379', 'Bornes', current_date - 70, current_date + 3);
insert into events (id, competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-00000000000a', 't2379-now',
   'T2379 haies', 'F', now() + interval '2 days', now() + interval '2 days'),
  ('c2379000-0000-0000-0000-0000000000e2', 'c2379000-0000-0000-0000-00000000000a', 't2379-old',
   'T2379 haies', 'F', now() - interval '62 days', now() - interval '62 days');
insert into entries (event_id, athlete_id)
select e.id, a.id from events e, athletes a where e.slug like 't2379-%' and a.slug like 't2379-%';

-- A prediction, saved before the bounds change.
insert into leagues (id, name, owner_id) values
  ('c2379000-0000-0000-0000-0000000000f1', 'T2379', 'c2379000-0000-0000-0000-000000000002');
insert into league_members (league_id, user_id, role) values
  ('c2379000-0000-0000-0000-0000000000f1', 'c2379000-0000-0000-0000-000000000002', 'owner');
insert into league_competitions (league_id, competition_id) values
  ('c2379000-0000-0000-0000-0000000000f1', 'c2379000-0000-0000-0000-00000000000a');
set local role authenticated;
select pg_temp.act_as('c2379000-0000-0000-0000-000000000002');
select lives_ok($$insert into predictions (user_id, event_id, p1, p2, p3, m1) values
  ('c2379000-0000-0000-0000-000000000002', 'c2379000-0000-0000-0000-0000000000e1',
   'c2379000-0000-0000-0000-000000000101', 'c2379000-0000-0000-0000-000000000102',
   'c2379000-0000-0000-0000-000000000103', 80)$$, 'a mark within the bounds is predicted');

-- An admin sets the bounds.
select pg_temp.act_as('c2379000-0000-0000-0000-000000000001');
select lives_ok($$insert into lines select 'one', admin_set_discipline_rules(
  'T2379 haies', 0.05, 0.1, true, 45, 60.5)$$, 'an admin sets the bounds of a discipline');
select is(pg_temp.bounds('T2379 haies'), '45-60.5', 'the discipline takes them');
select is(pg_temp.bounds('T2379 autre'), '6-90', 'the rest of its family does not');
select results_eq(
  $$select before -> 'T2379 haies' ->> 'mark_max', after -> 'T2379 haies' ->> 'mark_max',
           after -> 'T2379 autre' ? 'mark_max', reversible
    from admin_actions where id = (select id from lines where name = 'one')$$,
  $$values ('90', '60.5', false, true)$$, 'the history keeps the bounds before and after');
select is((select lo || '-' || hi from discipline_mark_range('T2379 haies', 'hurdles', 'time')), '45-60.5',
  'the Manager thresholds read the same bounds');
select ok(not mark_in_range('c2379000-0000-0000-0000-0000000000e1', 61), 'so do the predictions and the Chrono');

-- At once, without touching what is saved.
select pg_temp.act_as('c2379000-0000-0000-0000-000000000002');
select is((select trim_scale(m1) from predictions where event_id = 'c2379000-0000-0000-0000-0000000000e1'), 80::numeric,
  'a mark already saved stays');
select throws_ok($$update predictions set m2 = 61 where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$,
  'FT031', null, 'a new mark out of the new bounds is refused at once');
-- #2552: the app sends the podium and the three marks together; a mark goes with its athlete.
select lives_ok($$update predictions set p2 = 'c2379000-0000-0000-0000-000000000104', m1 = 80, m2 = null, m3 = null
  where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$, 'the podium changes with a mark saved before the bounds');
select lives_ok($$update predictions set p1 = p3, p3 = p1, m1 = null, m3 = 80
  where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$, 'the mark follows its athlete to another step');
select throws_ok($$update predictions set m3 = 81 where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$,
  'FT031', null, 'changed, it is checked against the new bounds');
select throws_ok($$update predictions set m3 = 80, m2 = 80 where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$,
  'FT031', null, 'the same mark for another athlete is a new one');
select throws_ok($$update predictions set p3 = 'c2379000-0000-0000-0000-000000000102', m3 = 80
  where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$,
  'FT031', null, 'so is one left on the step of an athlete who goes');
select lives_ok($$update predictions set p1 = p3, p3 = p1, m1 = 80, m3 = null
  where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$, 'and it moves back');
select lives_ok($$update predictions set m1 = 60.5 where event_id = 'c2379000-0000-0000-0000-0000000000e1'$$,
  'a bound itself is plausible');

-- Without bounds, the function of the app before this version: they stay.
select pg_temp.act_as('c2379000-0000-0000-0000-000000000001');
select lives_ok($$insert into lines select 'gaps', admin_set_discipline_rules(
  p_discipline => 'T2379 haies', p_tolerance => 0.06, p_chrono_margin => 0.1, p_family => false)$$,
  'the tolerance alone is still set');
select is(pg_temp.bounds('T2379 haies'), '45-60.5', 'and leaves the bounds');

-- Refusals.
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 60, 60)$$, '22023', null, 'a minimum under the maximum');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 70, 60)$$, '22023', null, 'not over it');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 0, 60)$$, '22023', null, 'positive bounds');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, -5, 60)$$, '22023', null, 'no negative bound');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 45, 'NaN')$$, '22023', null, 'a bound is a number');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 45, 100000)$$, '22023', null, 'no absurd bound');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 45.005, 60)$$, '22023', null, 'whole hundredths only');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 45, null)$$, '22023', null, 'both bounds or none');
select is(pg_temp.bounds('T2379 haies'), '45-60.5', 'a refusal leaves nothing behind');

-- « Annuler »: a later change of the tolerance stops the undo of a line that set it too.
select throws_ok($$select admin_undo_action((select id from lines where name = 'one'))$$, 'FT070', null,
  'a line changed since is not undone');
select lives_ok($$select admin_undo_action((select id from lines where name = 'gaps'))$$, 'the last one is');
select lives_ok($$select admin_undo_action((select id from lines where name = 'one'))$$, 'then the one before');
select is(pg_temp.bounds('T2379 haies'), '6-90', 'the bounds go back');
select lives_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 45, 60)$$, 'set again');

-- The marks on file. The sheet of an event wins over its podium; a typo (6.2 for 62) is not read.
reset role;
update events set starts_at = now(), lock_at = now() where slug = 't2379-now';
insert into event_performances (event_id, athlete_id, status, place, mark) values
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-000000000101', 'ok', 1, '52.10'),
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-000000000102', 'ok', 2, '1:01.50'),
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-000000000103', 'ok', 3, '6.2'),
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-000000000104', 'dnf', null, null),
  ('c2379000-0000-0000-0000-0000000000e2', 'c2379000-0000-0000-0000-000000000101', 'ok', 1, '44.00');
insert into results (event_id, athlete_id, rank, mark) values
  ('c2379000-0000-0000-0000-0000000000e1', 'c2379000-0000-0000-0000-000000000101', 1, '52.10'),
  ('c2379000-0000-0000-0000-0000000000e2', 'c2379000-0000-0000-0000-000000000102', 2, '55.00');
insert into athlete_records (athlete_id, discipline, kind, mark, mark_value, source) values
  ('c2379000-0000-0000-0000-000000000104', 'T2379 haies', 'pr', '50.00', 50, 'admin');
set local role authenticated;
select results_eq(
  $$select events, used, marks, trim_scale(lowest), trim_scale(highest), month_below, month_above
    from admin_discipline_marks() where discipline = 'T2379 haies'$$,
  $$values (2, true, 5, 44::numeric, 61.5::numeric, 1, 1)$$,
  'the marks on file, their extremes and the ones of this month out of the bounds');
select results_eq(
  $$select events, used, marks, lowest, month_below, month_above
    from admin_discipline_marks() where discipline = 'T2379 libre'$$,
  $$values (0, false, 0, null::numeric, 0, 0)$$, 'a discipline never used has nothing');
select is((select count(*) from admin_discipline_marks()), (select count(*) from disciplines),
  'one line per discipline');

-- The end of a discipline.
select throws_ok($$select admin_delete_discipline('T2379 haies')$$, 'FT128', null, 'a discipline with an event stays');
select throws_ok($$select admin_delete_discipline('T2379 nope')$$, 'FT003', null, 'an unknown one is not deleted');
reset role;
insert into player_details (profile_id, disciplines) values ('c2379000-0000-0000-0000-000000000002', array['T2379 autre'])
on conflict (profile_id) do update set disciplines = excluded.disciplines;
set local role authenticated;
select throws_ok($$select admin_delete_discipline('T2379 autre')$$, 'FT128', null, 'nor one a player chose');
select lives_ok($$select admin_delete_discipline('T2379 libre')$$, 'one never used goes');
select is((select count(*)::int from disciplines where name = 'T2379 libre'), 0, 'it is gone');
select results_eq(
  $$select before ->> 'discipline', after ->> 'discipline', payload -> 'deleted' ->> 'mark_max', reversible
    from admin_actions where action = 'delete_discipline' and payload ->> 'discipline' = 'T2379 libre'$$,
  $$values ('T2379 libre', null, '110', false)$$, 'the history says which one, and what it was');

-- A player, a visitor.
select pg_temp.act_as('c2379000-0000-0000-0000-000000000002');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 1, 99)$$, '42501', null, 'a player sets no bound');
select throws_ok($$select * from admin_discipline_marks()$$, '42501', null, 'nor reads the figures');
select throws_ok($$select admin_delete_discipline('T2379 autre')$$, '42501', null, 'nor deletes a discipline');
select throws_ok($$update disciplines set mark_max = 99$$, '42501', null, 'nor writes in the table');
reset role;
set local role anon;
select is(pg_temp.bounds('T2379 haies'), '45-60', 'a visitor reads the bounds');
select throws_ok($$select admin_set_discipline_rules('T2379 haies', 0.05, 0.1, false, 1, 99)$$, '42501', null, 'but sets none');
select throws_ok($$select * from admin_discipline_marks()$$, '42501', null, 'nor reads the figures');
select throws_ok($$select admin_delete_discipline('T2379 autre')$$, '42501', null, 'nor deletes a discipline');
reset role;
select ok(not has_function_privilege('authenticated', 'private.discipline_used(text)', 'execute'),
  'the inner functions stay in the database');
select throws_ok($$update disciplines set mark_min = 99 where name = 'T2379 haies'$$, '23514', null,
  'the table itself refuses a minimum over the maximum');

select * from finish();
rollback;
