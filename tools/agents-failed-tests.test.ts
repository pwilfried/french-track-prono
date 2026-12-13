import { spawnSync } from "node:child_process";

import { expect, it } from "vitest";

/** The failed tests ci/agents/lib.sh reads in a CI log (#1515). */
function failedTests(log: string) {
  const run = spawnSync("bash", ["-c", ". ci/agents/lib.sh; failed_tests"], {
    input: log,
    encoding: "utf8",
    env: { ...process.env, GITHUB_REPOSITORY: "owner/repo" },
  });
  expect(run.status).toBe(0);
  return run.stdout.split("\n").filter(Boolean);
}

it("names a failed Vitest test by its file and title", () => {
  expect(
    failedTests(
      "test\tTests\t2026-12-12T10:00:00.0000000Z \u001b[31m FAIL \u001b[39m src/domain/scoring.test.ts > scores a podium 12ms",
    ),
  ).toEqual(["src/domain/scoring.test.ts > scores a podium"]);
});

it("names a failed Playwright test once, without its line, retry or duration", () => {
  expect(
    failedTests(
      [
        "  ✘  3 [chromium] › e2e/leagues.spec.ts:42:3 › ranking › shows the season (5.2s)",
        "  ✘  4 [chromium] › e2e/leagues.spec.ts:42:3 › ranking › shows the season (retry #1) (5.0s)",
        "  1) [chromium] › e2e/leagues.spec.ts:42:3 › ranking › shows the season ─────────",
        "    [chromium] › e2e/leagues.spec.ts:42:3 › ranking › shows the season",
      ].join("\n"),
    ),
  ).toEqual(["e2e/leagues.spec.ts › ranking › shows the season"]);
});

it("names a failed pgTAP test by its description", () => {
  expect(failedTests("not ok 7 - R3: a player cannot read another league")).toEqual([
    "pgTAP › R3: a player cannot read another league",
  ]);
});

it("names nothing in a log without a failed test", () => {
  expect(failedTests("Error: Process completed with exit code 1.\nok 3 - passes")).toEqual([]);
});
