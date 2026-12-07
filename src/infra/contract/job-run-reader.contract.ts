import { describe, expect, it } from "vitest";

import type { JobRunReader } from "@/application/app-health";
import { UseCaseError, type ErrorCode } from "@/application/errors";

/**
 * An admin and a player `fan`, each with their own session; `record` writes a run of a job as a
 * scheduled script would (service_role), started `hoursAgo` hours ago.
 */
export type JobRunWorld = {
  admin: JobRunReader;
  fan: JobRunReader;
  record: (run: {
    job: string;
    hoursAgo: number;
    result: "ok" | "failed";
    done: number;
    failed: number;
  }) => Promise<void>;
};

async function codeOf(run: Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await run;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

/**
 * Contract of the JobRunReader port (#1294), run against the in-memory fake AND Supabase. The local
 * database is shared by every test: each test uses a job name of its own.
 */
export function jobRunReaderContract(name: string, world: () => Promise<JobRunWorld>) {
  describe(`JobRunReader contract: ${name}`, () => {
    it("refuses a player who is not an admin", async () => {
      const w = await world();
      expect(await codeOf(w.fan.latest())).toBe("NOT_ADMIN");
    });

    it("gives the admin the last run of a job, with the sums of its last 7 days", async () => {
      const w = await world();
      const job = `contract-${crypto.randomUUID().slice(0, 8)}`;
      await w.record({ job, hoursAgo: 10 * 24, result: "ok", done: 50, failed: 5 });
      await w.record({ job, hoursAgo: 30, result: "ok", done: 4, failed: 1 });
      await w.record({ job, hoursAgo: 2, result: "failed", done: 1, failed: 0 });

      const run = (await w.admin.latest()).find((r) => r.job === job);

      expect(run).toMatchObject({
        result: "failed",
        done: 1,
        failed: 0,
        doneWeek: 5,
        failedWeek: 1,
      });
      expect(Date.parse(run!.startedAt)).toBeGreaterThan(Date.now() - 3 * 3600 * 1000);
    });
  });
}
