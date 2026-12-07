import type { SupabaseClient } from "@supabase/supabase-js";

import type { JobRunReader } from "@/application/app-health";
import { UseCaseError } from "@/application/errors";

type Row = {
  job: string;
  started_at: string;
  finished_at: string;
  result: "ok" | "failed";
  done: number;
  failed: number;
  done_week: number;
  failed_week: number;
};

/** The client must carry the admin's session: `admin_job_runs()` checks who calls it. */
export function createSupabaseJobRunReader(client: SupabaseClient): JobRunReader {
  return {
    async latest() {
      const { data, error } = await client.rpc("admin_job_runs");
      if (error) {
        throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "JOB_RUNS_UNAVAILABLE", {
          cause: error.code,
        });
      }
      return ((data as Row[] | null) ?? []).map((row) => ({
        job: row.job,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
        result: row.result,
        done: Number(row.done),
        failed: Number(row.failed),
        doneWeek: Number(row.done_week),
        failedWeek: Number(row.failed_week),
      }));
    },
  };
}
