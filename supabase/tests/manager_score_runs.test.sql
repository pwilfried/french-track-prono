-- pgTAP: the last Manager computation of each competition (#1307). Only an admin reads it: when,
-- how many teams, how many results were sent after it.
--   One competition with two events; a Manager league with players 1 and 2, scored an hour ago;
--   a result of event 1 sent before that computation, then results of event 2 sent twice after
--   it. Player 3 is admin. A second competition has no computation.
-- Rolled back at the end.
begin;
select plan(8);

insert into auth.users (id, email) values
  ('9e510000-0000-0000-0000-000000000001', 'one@example.test'),
  ('9e510000-0000-0000-0000-000000000002', 'two@example.test'),
  ('9e510000-0000-0000-0000-000000000003', 'admin@example.test');
insert into profiles (id, pseudo, age_confirmed_at) values
  ('9e510000-0000-0000-0000-000000000001', 'Run Un', now()),
  ('9e510000-0000-0000-0000-000000000002', 'Run Deux', now()),
  ('9e510000-0000-0000-0000-000000000003', 'Run Admin', now());
update profiles set is_admin = true where id = '9e510000-0000-0000-0000-000000000003';

insert into competitions (id, slug, name, starts_on, ends_on) values
  ('9e510000-0000-0000-0000-0000000000c1', 'run-c1', 'Run Meeting', current_date, current_date),
  ('9e510000-0000-0000-0000-0000000000c2', 'run-c2', 'Run Other', current_date, current_date);
insert into events (id, competition_id, slug, discipline, gender, round, starts_at, lock_at) values
  ('9e510000-0000-0000-0000-0000000000e1', '9e510000-0000-0000-0000-0000000000c1', 'run-e1',
   '100 m', 'F', 'final', now() - interval '3 hours', now() - interval '3 hours'),
  ('9e510000-0000-0000-0000-0000000000e2', '9e510000-0000-0000-0000-0000000000c1', 'run-e2',
   '200 m', 'F', 'final', now() - interval '2 hours', now() - interval '2 hours'),
  ('9e510000-0000-0000-0000-0000000000e3', '9e510000-0000-0000-0000-0000000000c2', 'run-e3',
   '100 m', 'M', 'final', now() - interval '2 hours', now() - interval '2 hours');

insert into manager_leagues (id, name, owner_id, rules, competition_ids, mercato_opened_at,
                             mercato_closed_at)
values ('9e510000-0000-0000-0000-0000000000f1', 'Runs', '9e510000-0000-0000-0000-000000000001',
        '{"bonuses": {}}', array['9e510000-0000-0000-0000-0000000000c1']::uuid[],
        now() - interval '3 days', now() - interval '1 day');
insert into manager_members (league_id, user_id) values
  ('9e510000-0000-0000-0000-0000000000f1', '9e510000-0000-0000-0000-000000000001'),
  ('9e510000-0000-0000-0000-0000000000f1', '9e510000-0000-0000-0000-000000000002');
insert into manager_scores (league_id, competition_id, user_id, lined_up, total, hungarian, bonus,
                            predictions, computed_at)
select '9e510000-0000-0000-0000-0000000000f1', '9e510000-0000-0000-0000-0000000000c1', m.user_id,
       false, 0, 0, 0, 0, now() - interval '1 hour'
from manager_members m where m.league_id = '9e510000-0000-0000-0000-0000000000f1';

insert into admin_actions (admin_id, action, event_id, payload, at) values
  ('9e510000-0000-0000-0000-000000000003', 'set_performances',
   '9e510000-0000-0000-0000-0000000000e1', '[]', now() - interval '2 hours'),
  ('9e510000-0000-0000-0000-000000000003', 'set_performances',
   '9e510000-0000-0000-0000-0000000000e2', '[]', now() - interval '30 minutes'),
  ('9e510000-0000-0000-0000-000000000003', 'set_performances',
   '9e510000-0000-0000-0000-0000000000e2', '[]', now() - interval '20 minutes'),
  ('9e510000-0000-0000-0000-000000000003', 'set_performances',
   '9e510000-0000-0000-0000-0000000000e3', '[]', now() - interval '10 minutes');

create function pg_temp.as_player(p_n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub',
    '9e510000-0000-0000-0000-00000000000' || p_n, 'role', 'authenticated', 'aal', 'aal2')::text,
    true)
$$;
grant execute on function pg_temp.as_player(int) to authenticated;

set local role authenticated;
select pg_temp.as_player(3);

select is(
  (select r.teams from admin_manager_score_runs() r where r.competition_slug = 'run-c1'),
  2, 'the admin reads how many teams the last computation scored');

select ok(
  (select r.computed_at between now() - interval '61 minutes' and now() - interval '59 minutes'
   from admin_manager_score_runs() r where r.competition_slug = 'run-c1'),
  'the admin reads when the last computation ran');

select is(
  (select r.competition_name from admin_manager_score_runs() r
   where r.competition_slug = 'run-c1'),
  'Run Meeting', 'a computation comes with the name of its competition');

select is(
  (select r.results_after from admin_manager_score_runs() r where r.competition_slug = 'run-c1'),
  1, 'each event whose results were sent after the computation counts once');

select is(
  (select count(*)::int from admin_manager_score_runs() r where r.competition_slug = 'run-c2'),
  0, 'a competition never computed has no line');

select pg_temp.as_player(1);
select throws_ok('select * from admin_manager_score_runs()', '42501', null,
  'a player does not read the computations');

-- Break check v0.46.2 (#1590): the admin without their second factor (aal1) reads nothing.
select set_config('request.jwt.claims', json_build_object('sub',
  '9e510000-0000-0000-0000-000000000003', 'role', 'authenticated', 'aal', 'aal1')::text, true);
select throws_ok('select * from admin_manager_score_runs()', '42501', null,
  'an admin without the second factor does not read the computations');

reset role;
set local role anon;
select throws_ok('select * from admin_manager_score_runs()', '42501', null,
  'an anonymous visitor cannot call it');

select * from finish();
rollback;
