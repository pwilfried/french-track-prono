-- pgTAP: the tolerance and the « Chrono » margin of a discipline (#1320): set by an admin only,
-- within bounds, kept by a competition past its first lock, undone in one go. Rolled back at the end.
begin;
select plan(35);

insert into auth.users (id, email) values
  ('c1320000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('c1320000-0000-0000-0000-000000000002', 'player@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('c1320000-0000-0000-0000-000000000001', 'AdminDisciplines', now(), true),
  ('c1320000-0000-0000-0000-000000000002', 'JoueurDisciplines', now(), false);

-- Three disciplines of a family nobody else uses here: every other one is moved away.
update disciplines set family = 'sprint' where family = 'throws';
insert into disciplines (name, family, unit, lower_is_better, tolerance) values
  ('T1320 poids', 'throws', 'distance', false, 0.5),
  ('T1320 disque', 'throws', 'distance', false, 0.4),
  ('T1320 haies', 'hurdles', 'time', true, 0.05);
-- « running » locked an hour ago, « coming » locks tomorrow.
insert into competitions (id, slug, name, starts_on, ends_on) values
  ('c1320000-0000-0000-0000-00000000000a', 't1320-running', 'Running', current_date - 1, current_date + 2),
  ('c1320000-0000-0000-0000-00000000000b', 't1320-coming', 'Coming', current_date, current_date + 3);
insert into events (competition_id, slug, discipline, gender, starts_at, lock_at) values
  ('c1320000-0000-0000-0000-00000000000a', 't1320-a1', 'T1320 poids', 'F', now(), now() - interval '1 hour'),
  ('c1320000-0000-0000-0000-00000000000b', 't1320-b1', 'T1320 poids', 'F', now() + interval '1 day', now() + interval '1 day');
update scale_versions set saved_at = now() - interval '100 days';

create function pg_temp.rules(p_slug text, p_discipline text) returns text language sql as $$
  select string_agg(trim_scale(value)::text, ' ' order by key desc) from competition_scale(p_slug)
  where key in ('tolerance:' || p_discipline, 'chrono_margin:' || p_discipline)$$;
grant execute on function pg_temp.rules(text, text) to anon, authenticated;
create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"%s","role":"authenticated","aal":"aal2"}', p_user), true)$$;
grant execute on function pg_temp.act_as(text) to authenticated;
create temp table lines (name text primary key, id uuid);
grant all on lines to authenticated;

select is((select count(*)::int from disciplines d where not exists (
    select 1 from scale_versions v where v.key = 'tolerance:' || d.name)
  or not exists (select 1 from scale_versions v where v.key = 'chrono_margin:' || d.name)), 0,
  'every discipline has a tolerance and a margin in the scale');
select is((select chrono_margin from disciplines where name = 'T1320 poids'), 0.3,
  'a new discipline starts with the margin of its family');
select is((select chrono_margin from disciplines where name = 'Marathon'), 3::numeric,
  'the disciplines so far keep the margin they had');

set local role authenticated;
select pg_temp.act_as('c1320000-0000-0000-0000-000000000001');
select lives_ok($$insert into lines select 'one', admin_set_discipline_rules('T1320 poids', 0.25, 0.6)$$,
  'an admin sets the rules of a discipline');
select is(pg_temp.rules('t1320-running', 'T1320 poids'), '0.5 0.3',
  'the competition under way keeps its tolerance and its margin');
select is(pg_temp.rules('t1320-coming', 'T1320 poids'), '0.25 0.6', 'the next one takes the new ones');
select is(pg_temp.rules('t1320-coming', 'T1320 disque'), '0.4 0.3', 'the rest of the family stays');

select lives_ok($$insert into lines select 'family', admin_set_discipline_rules('T1320 poids', 0.2, 0.35, true)$$,
  'an admin sets the rules of a whole family');
select is(pg_temp.rules('t1320-coming', 'T1320 poids'), '0.2 0.35', 'the discipline takes them');
select is(pg_temp.rules('t1320-coming', 'T1320 disque'), '0.2 0.35', 'so does the rest of its family');
select is(pg_temp.rules('t1320-coming', 'T1320 haies'), '0.05 0.1', 'another family does not');
select is(pg_temp.rules('t1320-running', 'T1320 disque'), '0.4 0.3', 'nor the competition under way');
select results_eq(
  $$select before, after, reversible from admin_actions where id = (select id from lines where name = 'family')$$,
  $$values ('{"T1320 poids": {"tolerance": 0.25, "chrono_margin": 0.6},
              "T1320 disque": {"tolerance": 0.4, "chrono_margin": 0.3}}'::jsonb,
            '{"T1320 poids": {"tolerance": 0.2, "chrono_margin": 0.35},
              "T1320 disque": {"tolerance": 0.2, "chrono_margin": 0.35}}'::jsonb, true)$$,
  'one line of the history keeps every value before and after');

-- « Annuler ».
select throws_ok($$select admin_undo_action((select id from lines where name = 'one'))$$, 'FT070', null,
  'a change made over since is not undone');
select lives_ok($$select admin_undo_action((select id from lines where name = 'family'))$$,
  'the change of a family is undone');
select is(pg_temp.rules('t1320-coming', 'T1320 poids'), '0.25 0.6', 'the discipline goes back');
select is(pg_temp.rules('t1320-coming', 'T1320 disque'), '0.4 0.3', 'so does its family');
select throws_ok($$select admin_undo_action((select id from lines where name = 'family'))$$, 'FT069', null,
  'it is undone once');

-- Bounds.
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0, 0.3)$$, '22023', null, 'no tolerance of 0');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.3, -1)$$, '22023', null, 'no negative margin');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 5.01, 0.3)$$, '22023', null, 'no absurd tolerance');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.3, 'NaN')$$, '22023', null, 'a margin is a number');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.3, null)$$, '22023', null, 'a margin is given');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.055, 0.3)$$, '22023', null, 'whole hundredths only');
select throws_ok($$select admin_set_discipline_rules('T1320 nope', 0.3, 0.3)$$, 'FT003', null, 'an unknown discipline');
select throws_ok($$select admin_set_discipline_rules('T1320 nope', 0.3, 0.3, true)$$, 'FT003', null,
  'an unknown discipline has no family');
select is(pg_temp.rules('t1320-coming', 'T1320 poids'), '0.25 0.6', 'a refusal leaves nothing behind');

select pg_temp.act_as('c1320000-0000-0000-0000-000000000002');
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.3, 0.3)$$, '42501', null,
  'a player sets nothing');
select throws_ok($$select admin_undo_action((select id from lines where name = 'one'))$$, '42501', null,
  'a player undoes nothing');
select throws_ok($$update disciplines set chrono_margin = 5$$, '42501', null, 'nor writes in the table');
reset role;
set local role anon;
select throws_ok($$select admin_set_discipline_rules('T1320 poids', 0.3, 0.3)$$, '42501', null,
  'a visitor sets nothing');
select is(pg_temp.rules('t1320-running', 'T1320 poids'), '0.5 0.3',
  'a visitor reads the rules of a competition');
reset role;

-- The old function, until the app no longer calls it.
set local role authenticated;
select pg_temp.act_as('c1320000-0000-0000-0000-000000000001');
select lives_ok($$select set_discipline_tolerance('T1320 poids', 0.45)$$, 'the tolerance alone is still set');
select is(pg_temp.rules('t1320-running', 'T1320 poids'), '0.5 0.3', 'without touching the competition under way');
reset role;

delete from disciplines where name = 'T1320 haies';
select is((select count(*)::int from scale_versions where key like '%:T1320 haies'), 0,
  'a discipline deleted leaves nothing in the scale');

select * from finish();
rollback;
