import { describe, expect, it } from "vitest";

import type { JobRun } from "@/domain/app-health";

import { getAppHealth, type ErrorCounter, type JobRunReader } from "./app-health";
import { UseCaseError } from "./errors";

const NOW = new Date("2026-12-07T08:00:00Z");

const runsOf = (runs: JobRun[], admin = true): JobRunReader => ({
  async latest() {
    if (!admin) throw new UseCaseError("NOT_ADMIN");
    return runs;
  },
});

const errorsOf = (count: number | null | "down"): ErrorCounter => ({
  async lastDay() {
    if (count === "down") throw new UseCaseError("ERROR_COUNT_UNAVAILABLE");
    return count;
  },
});

const trophies: JobRun = {
  job: "trophies",
  startedAt: "2026-12-07T05:23:00Z",
  finishedAt: "2026-12-07T05:24:00Z",
  result: "ok",
  done: 12,
  failed: 0,
  doneWeek: 30,
  failedWeek: 0,
};

describe("app health of the dashboard", () => {
  it("gives the admin the jobs, the notifications and the errors of the production", async () => {
    // Given the trophies drawn this morning, and 3 errors in Sentry
    const health = await getAppHealth({ runs: runsOf([trophies]), errors: errorsOf(3) }).execute({
      now: NOW,
    });

    // Then the trophies are OK, the errors to watch
    expect(health.jobs.find((j) => j.job === "trophies")).toMatchObject({
      state: "ok",
      last: { done: 12 },
    });
    expect(health.errors).toEqual({ count: 3, state: "watch" });
    expect(health.notifications).toEqual({ sent: 0, failed: 0, state: "ok" });
  });

  it("shows no count of errors without a token, or when Sentry does not answer", async () => {
    for (const count of [null, "down"] as const) {
      const health = await getAppHealth({
        runs: runsOf([]),
        errors: errorsOf(count),
      }).execute({ now: NOW });
      expect(health.errors).toEqual({ count: null, state: null });
    }
  });

  it("refuses a player who is not an admin", async () => {
    await expect(
      getAppHealth({ runs: runsOf([], false), errors: errorsOf(0) }).execute({ now: NOW }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});
