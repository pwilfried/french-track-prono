import type { JobRunReader } from "@/application/app-health";
import { UseCaseError } from "@/application/errors";
import type { JobRun } from "@/domain/app-health";

type Row = Pick<JobRun, "job" | "startedAt" | "finishedAt" | "result" | "done" | "failed">;

const WEEK = 7 * 24 * 3600 * 1000;

/** Test double of the JobRunReader port (#1294): runs written by hand, read as admin_job_runs(). */
export function createInMemoryJobRunStore(now: () => Date = () => new Date()) {
  const rows: Row[] = [];
  return {
    record(row: Row) {
      rows.push(row);
    },
    reader(session: { admin: boolean }): JobRunReader {
      return {
        async latest() {
          if (!session.admin) throw new UseCaseError("NOT_ADMIN");
          const since = now().getTime() - WEEK;
          const jobs = [...new Set(rows.map((r) => r.job))].sort();
          return jobs.map((job) => {
            const runs = rows.filter((r) => r.job === job);
            const last = runs.reduce((a, b) =>
              Date.parse(b.startedAt) > Date.parse(a.startedAt) ? b : a,
            );
            const week = runs.filter((r) => Date.parse(r.startedAt) >= since);
            return {
              ...last,
              doneWeek: week.reduce((n, r) => n + r.done, 0),
              failedWeek: week.reduce((n, r) => n + r.failed, 0),
            };
          });
        },
      };
    },
  };
}
