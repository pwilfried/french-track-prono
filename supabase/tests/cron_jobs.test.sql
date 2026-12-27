-- pgTAP: lighter pg_cron jobs (#1410). Each job runs through private.cron_run: one run at a time,
-- an early exit when there is nothing to do, the cron history purged in small batches.
begin;
select plan(16);

-- Schedules: the carry-over every 5 minutes, the others at the minute, the purge every 10.
select is((select schedule from cron.job where jobname = 'manager-lineup-carry-over'),
  '*/5 * * * *', 'the lineup carry-over runs every 5 minutes');
select is((select command from cron.job where jobname = 'manager-lineup-carry-over'),
  $$select private.cron_run('manager-lineup-carry-over')$$, 'through cron_run');
select is((select schedule from cron.job where jobname = 'cron-history-purge'),
  '*/10 * * * *', 'the cron history is purged every 10 minutes');
select is((select count(*)::int from cron.job
           where jobname in ('push-notifications', 'manager-rounds', 'manager-lineup-carry-over',
                             'cron-history-purge', 'joker-cuts')
             and command like 'select private.cron_run(%'), 5,
  'every job goes through cron_run, once');

-- No overlap: while another session holds the job, a run ends at once, doing nothing. Tested
-- first, as a run below keeps its lock until the end of this transaction. The other session
-- connects with a password, as dblink requires.
create extension if not exists dblink with schema extensions;
select extensions.dblink_connect('other', format(
  'host=%s port=%s dbname=%s user=postgres password=postgres',
  coalesce(host(inet_server_addr()), '127.0.0.1'), coalesce(inet_server_port(), 5432),
  current_database()));
select * from extensions.dblink('other',
  $$select 1 from (select pg_advisory_lock(hashtext('cron:manager-rounds'))) x$$) as t(ok int);
select is(private.cron_run('manager-rounds'), 'busy', 'a run never overlaps the previous one');
select is(private.cron_run('manager-lineup-carry-over'), 'done', 'the other jobs still run');
select * from extensions.dblink('other', $$select pg_advisory_unlock_all()::text$$) as t(ok text);
select extensions.dblink_disconnect('other');

-- Nothing to do: each function ends at once.
delete from manager_leagues;
delete from push_subscriptions;
select is(private.close_manager_rounds(), 0, 'no mercato to open nor running: nothing closed');
select is(private.manager_carry_over_lineups(), 0, 'no lineup to carry over');
select is(private.push_notifications_call(), null, 'no device: the Edge Function is not called');
select is(private.cron_run('manager-rounds'), 'done', 'a run with nothing to do ends');

-- An unknown job is refused.
select throws_ok($$select private.cron_run('nothing')$$, '20000', null, 'an unknown job is refused');

-- The cron history: older than 7 days, deleted in batches, the oldest first.
delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '7 days';
insert into cron.job_run_details (jobid, runid, job_pid, database, username, command, status,
                                  return_message, start_time, end_time)
select 1, 900000000 + n, 1, 'postgres', 'postgres', 'select 1', 'succeeded', '1 row',
  now() - make_interval(days => 20 - n), now() - make_interval(days => 20 - n)
from generate_series(1, 15) n;
select is(private.purge_cron_history(5), 5, 'a batch deletes at most its size');
select is(private.purge_cron_history(5), 5, 'the next batch the next time');
select is(private.purge_cron_history(5), 2, 'only what is older than 7 days');
select is((select min(runid)::int from cron.job_run_details where runid > 900000000), 900000013,
  'the last 7 days stay');

-- The app never runs a job.
set local role authenticated;
select throws_ok($$select private.cron_run('manager-rounds')$$, '42501', null,
  'the app cannot run a cron job');
reset role;

select * from finish();
rollback;
