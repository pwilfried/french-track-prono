-- pgTAP: the runs of the scheduled jobs (#1294). Read by the admins only, written by the
-- service_role key and the pg_cron jobs (private.cron_run), never by a client. The local database
-- may hold other runs: this test's rows are found by their own job names or compared before and
-- after. Rolled back at the end.
begin;
select plan(22);

-- Rights.
select ok(not has_table_privilege('anon', 'job_runs', 'select'), 'a visitor cannot read job_runs');
select ok(not has_table_privilege('authenticated', 'job_runs', 'insert'),
  'a player cannot write a run');
select ok(not has_table_privilege('authenticated', 'job_runs', 'update'),
  'a player cannot change a run');
select ok(not has_table_privilege('authenticated', 'job_runs', 'delete'),
  'a player cannot delete a run');
select ok(has_table_privilege('service_role', 'job_runs', 'insert'),
  'the scheduled scripts write with the service_role key');
select ok(not has_function_privilege('anon', 'admin_job_runs()', 'execute'),
  'a visitor cannot call admin_job_runs');
select ok(not has_function_privilege('authenticated', 'private.purge_job_runs(int)', 'execute'),
  'a player cannot purge the runs');

-- Checks of the table.
select throws_ok($$insert into job_runs (job, started_at, result) values ('trophies', now(), 'maybe')$$,
  '23514', null, 'a result is ok or failed');
select throws_ok($$insert into job_runs (job, started_at, result, summary)
                   values ('trophies', now(), 'ok', repeat('x', 201))$$,
  '23514', null, 'a summary stays short');

insert into auth.users (id, email) values
  ('b1294000-0000-0000-0000-000000000001', 'admin-health@example.test'),
  ('b1294000-0000-0000-0000-000000000002', 'player-health@example.test');
insert into profiles (id, pseudo, age_confirmed_at, is_admin) values
  ('b1294000-0000-0000-0000-000000000001', 'Admin Santé', now(), true),
  ('b1294000-0000-0000-0000-000000000002', 'Joueur Santé', now(), false);

-- Two runs of a job: the last one counts, the sums cover the last 7 days only.
insert into job_runs (job, started_at, finished_at, result, done, failed) values
  ('health-test', now() - interval '10 days', now() - interval '10 days', 'ok', 100, 9),
  ('health-test', now() - interval '2 days', now() - interval '2 days', 'ok', 5, 1),
  ('health-test', now() - interval '1 hour', now() - interval '1 hour', 'failed', 2, 0);

-- A player reads nothing, and cannot call the function.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"b1294000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*) from job_runs), 0::bigint, 'a player reads no run');
select throws_ok($$select * from admin_job_runs()$$, '42501', null,
  'a player cannot read the job runs');
select throws_ok($$insert into job_runs (job, started_at, result) values ('x-job', now(), 'ok')$$,
  '42501', null, 'a player cannot write a run');

-- An admin reads them.
select set_config('request.jwt.claims',
  '{"sub":"b1294000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((select count(*) from job_runs where job = 'health-test') = 3, 'an admin reads the runs');
select is((select result from admin_job_runs() where job = 'health-test'), 'failed',
  'the last run of a job is given');
select is((select done_week from admin_job_runs() where job = 'health-test'), 7::bigint,
  'what the job did is summed over the last 7 days');
select is((select failed_week from admin_job_runs() where job = 'health-test'), 1::bigint,
  'what failed too');
reset role;

-- pg_cron: a run with nothing to do writes one row an hour at most, a failure always.
delete from job_runs where job = 'manager-rounds';
delete from manager_leagues;
select is(private.cron_run('manager-rounds'), 'done', 'a run with nothing to do ends');
select is((select count(*) from job_runs where job = 'manager-rounds' and result = 'ok'),
  1::bigint, 'the first run of the hour is written');
select private.cron_run('manager-rounds');
select is((select count(*) from job_runs where job = 'manager-rounds'), 1::bigint,
  'the next runs with nothing to do are not');

-- A failing job is written failed, with its SQLSTATE, and cron_run says so.
create or replace function private.close_manager_rounds() returns int
language plpgsql as $$ begin raise exception 'boom' using errcode = 'P0001'; end $$;
select is(private.cron_run('manager-rounds'), 'failed', 'a failed run says so');
select is((select summary from job_runs where job = 'manager-rounds' and result = 'failed'),
  'SQLSTATE P0001', 'the failure is written with its SQLSTATE only');

-- league-seasons goes through cron_run.
select is((select command from cron.job where jobname = 'league-seasons'),
  $$select private.cron_run('league-seasons')$$, 'league-seasons goes through cron_run');

select * from finish();
rollback;
