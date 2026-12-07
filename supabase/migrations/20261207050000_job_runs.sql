-- #1294: the runs of the scheduled jobs, for the « Santé de l'app » block of the back-office
-- dashboard. A failed or late job no longer shows only in GitHub Actions, Supabase or Sentry.
--   Writers  the scripts of the scheduled workflows (scripts/*.mjs: service_role key or the
--            Management API), the Edge Function push-notifications (its sends and failures),
--            and the pg_cron jobs through private.cron_run. No client writes.
--   Readers  the admins only: the policy below, and admin_job_runs() for the dashboard.
--   pg_cron  a job at the minute writes a row when it did something, a failed run always, and
--            otherwise one row an hour at most (#1410: no write every minute for nothing).
--   Purge    the rows older than 60 days, in small batches, by the cron-history-purge job.
-- The jobs watched and how late each may be: src/domain/app-health.ts (JOBS).

create table job_runs (
  id bigint generated always as identity primary key,
  job text not null check (job ~ '^[a-z][a-z0-9-]{1,39}$'),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  result text not null check (result in ('ok', 'failed')),
  -- What the run did (trophies awarded, notifications sent…) and what failed.
  done int not null default 0 check (done >= 0),
  failed int not null default 0 check (failed >= 0),
  -- Short and technical (an error code or a SQLSTATE): never a player's data.
  summary text check (char_length(summary) <= 200),
  check (finished_at >= started_at)
);
create index job_runs_job_started_idx on job_runs (job, started_at desc);

alter table job_runs enable row level security;
revoke all on job_runs from public, anon, authenticated;
grant select on job_runs to authenticated;
grant select, insert, delete on job_runs to service_role;
create policy job_runs_admin_read on job_runs for select to authenticated using (is_admin());

-- The last run of each job, with the sums of its last 7 days; only to an admin.
create function admin_job_runs()
returns table (job text, started_at timestamptz, finished_at timestamptz, result text,
               done int, failed int, done_week bigint, failed_week bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not is_admin() then
    raise exception 'only an admin reads the job runs' using errcode = '42501';
  end if;
  return query
  select l.job, l.started_at, l.finished_at, l.result, l.done, l.failed,
         coalesce(w.done_week, 0)::bigint, coalesce(w.failed_week, 0)::bigint
  from (select distinct on (r.job) r.*
        from job_runs r
        order by r.job, r.started_at desc, r.id desc) l
  cross join lateral (
    select sum(r.done) as done_week, sum(r.failed) as failed_week
    from job_runs r
    where r.job = l.job and r.started_at >= now() - interval '7 days'
  ) w
  order by l.job;
end $$;
revoke execute on function admin_job_runs() from public, anon;
grant execute on function admin_job_runs() to authenticated;

-- Deletes the rows older than 60 days, p_batch at most (the oldest first); how many.
create function private.purge_job_runs(p_batch int default 1000) returns int
language plpgsql security definer set search_path = public as $$
declare v_deleted int;
begin
  delete from job_runs
  where id in (select r.id from job_runs r
               where r.started_at < now() - interval '60 days'
               order by r.id
               limit p_batch);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end $$;
revoke execute on function private.purge_job_runs(int) from public, anon, authenticated;

-- As in 20261206210000_lighter_cron_jobs.sql, with a row in job_runs: a failed run is written
-- (its SQLSTATE) instead of being lost in the cron history, a run that did something is written
-- with what it did, any other run once an hour at most. league-seasons goes through it too.
-- 'done', 'busy' (the previous run still going, nothing done) or 'failed'.
create or replace function private.cron_run(p_job text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_started timestamptz := clock_timestamp();
  v_done bigint := 0;
begin
  if p_job is null or p_job not in ('push-notifications', 'manager-rounds',
                                    'manager-lineup-carry-over', 'cron-history-purge',
                                    'league-seasons') then
    raise exception 'unknown cron job %', p_job using errcode = '20000';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('cron:' || p_job)) then
    return 'busy';
  end if;
  begin
    case p_job
      -- The sends are written by the Edge Function itself (pg_net calls it afterwards).
      when 'push-notifications' then perform private.push_notifications_call();
      when 'manager-rounds' then v_done := private.close_manager_rounds();
      when 'manager-lineup-carry-over' then v_done := private.manager_carry_over_lineups();
      -- What the purge deletes is not worth a row every 10 minutes.
      when 'cron-history-purge' then
        perform private.purge_cron_history();
        perform private.purge_job_runs();
      when 'league-seasons' then perform private.freeze_league_seasons();
    end case;
  exception when others then
    insert into job_runs (job, started_at, finished_at, result, summary)
    values (p_job, v_started, clock_timestamp(), 'failed', 'SQLSTATE ' || sqlstate);
    return 'failed';
  end;
  if v_done > 0 or not exists (select 1 from job_runs
                               where job = p_job and started_at > now() - interval '1 hour') then
    insert into job_runs (job, started_at, finished_at, result, done)
    values (p_job, v_started, clock_timestamp(), 'ok', least(v_done, 2147483647)::int);
  end if;
  return 'done';
end $$;
revoke execute on function private.cron_run(text) from public, anon, authenticated;

-- league-seasons through cron_run, at the same time as before.
select cron.unschedule(jobid) from cron.job where jobname = 'league-seasons';
select cron.schedule('league-seasons', '15 3 * * *', $$select private.cron_run('league-seasons')$$);
