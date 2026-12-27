-- Pre-production only (#2084): the every-minute pg_cron jobs run less often there. On 21 Dec 2026
-- the free pre-production database starved after a day of merges (« job startup timeout » up to
-- 10 per 5 minutes, writes of 15 to 65 s). Nobody waits for a reminder or a bidding round there,
-- nor for a joker stopped by an admin who closed the page, and the e2e tests call these functions
-- themselves. Production keeps the migrations' schedules (docs/decisions/taches-cron.md). Run by
-- ci/preprod/db-push.sh after each push: a migration that schedules a job again is slowed down at
-- once. Idempotent; a job that does not exist is skipped.
select j.jobname, cron.alter_job(j.jobid, schedule := s.schedule)
from cron.job j
join (values
  ('push-notifications', '*/5 * * * *'),
  ('manager-rounds', '*/5 * * * *'),
  ('joker-cuts', '*/5 * * * *'),
  ('manager-lineup-carry-over', '*/15 * * * *')
) as s (jobname, schedule) on s.jobname = j.jobname
where j.schedule <> s.schedule;
