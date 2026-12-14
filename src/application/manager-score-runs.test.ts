import { describe, expect, it } from "vitest";

import { UseCaseError } from "./errors";
import {
  listManagerScoreRuns,
  type ManagerScoreRun,
  type ManagerScoreRunRepository,
} from "./manager-score-runs";

const run = (slug: string, computedAt: string, resultsAfter = 0): ManagerScoreRun => ({
  competitionSlug: slug,
  competitionName: `Meeting ${slug}`,
  computedAt,
  teams: 4,
  resultsAfter,
});

const runs = (lines: ManagerScoreRun[] | "not_admin"): ManagerScoreRunRepository => ({
  runs: async () => lines,
});

describe("listManagerScoreRuns", () => {
  it("shows the admin the last computation of each competition, the latest first, and whether it is up to date", async () => {
    // Given a competition computed after its last result, another with a result sent after it
    const repository = runs([
      run("early", "2026-07-10T20:00:00Z"),
      run("late", "2026-07-12T21:00:00Z", 1),
    ]);

    // When the admin opens Manager › Points
    const shown = await listManagerScoreRuns({ runs: repository }).execute();

    // Then each competition tells when, how many teams, and whether to compute again
    expect(shown).toEqual([
      { ...run("late", "2026-07-12T21:00:00Z", 1), upToDate: false },
      { ...run("early", "2026-07-10T20:00:00Z"), upToDate: true },
    ]);
  });

  it("refuses a player who is not admin", async () => {
    await expect(listManagerScoreRuns({ runs: runs("not_admin") }).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});
