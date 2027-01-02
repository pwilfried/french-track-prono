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

// Copied from the log of main on 5d458e8 (run 53250334397), as `gh run view --log-failed` prints it:
// gh 2.108 writes the escape character of the colours as « ^[ ».
it("names the file of a Vitest suite that fails outside any test (#3359)", () => {
  const file = "src/infra/national-team-admin-repository.contract.test.ts";
  const log = `Database (Supabase local, pgTAP, adapters)\tUNKNOWN STEP\t2027-01-02T04:57:21.0580759Z ^[[41m^[[1m FAIL ^[[22m^[[49m ${file}^[[2m [ ${file} ]^[[22m`;
  expect(failedTests(log)).toEqual([file]);
});

it("names a failed Vitest test when gh writes its colours as « ^[ » (#3359)", () => {
  expect(
    failedTests(
      "Tests\tUNKNOWN STEP\t2027-01-02T04:57:21.0580759Z ^[[41m^[[1m FAIL ^[[22m^[[49m src/domain/scoring.test.ts^[[2m > ^[[22mscores a podium",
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

// Copied from the log of PR #3133 (run 53052617316), as `gh run view --log-failed` prints it.
const realLog = [
  "2026-12-31T23:11:26.4311864Z   ✓  87 e2e/event-checklist.spec.ts:7:1 › an admin prepares a final from its checklist, then its settings lock at the lock time (3.5s)",
  "2026-12-31T23:11:34.2845776Z   ✘  88 e2e/events-my-leagues.spec.ts:6:1 › the competitions sheet offers the competitions of my leagues first (7.3s)",
  "2026-12-31T23:11:40.4020066Z   ✓  89 e2e/family-ranking.spec.ts:7:1 › a player who agrees appears in the ranking of their family, one who does not never does (5.3s)",
  "2026-12-31T23:12:01.5250442Z   1) e2e/events-my-leagues.spec.ts:6:1 › the competitions sheet offers the competitions of my leagues first ",
  "2026-12-31T23:12:01.5250891Z ",
  "2026-12-31T23:12:01.5251064Z     Error: expect(locator).toBeVisible() failed",
  "2026-12-31T23:12:01.5261745Z   1 failed",
  "2026-12-31T23:12:01.5262141Z     e2e/events-my-leagues.spec.ts:6:1 › the competitions sheet offers the competitions of my leagues first ",
  "2026-12-31T23:12:01.5262463Z   92 passed (5.8m)",
].map((line) => `End-to-end shard 1\tUNKNOWN STEP\t${line}`);
const realFailure =
  "e2e/events-my-leagues.spec.ts › the competitions sheet offers the competitions of my leagues first";

it("names only the failed test of a real Playwright log, not the ones that passed (#3157)", () => {
  expect(failedTests(realLog.join("\n"))).toEqual([realFailure]);
});

it.each(["✘", "1)"])("reads a Playwright failure from its « %s » line alone (#3157)", (mark) => {
  const log = realLog.filter((line) => line.includes(`  ${mark} `));
  expect(log).toHaveLength(1);
  expect(failedTests(log[0])).toEqual([realFailure]);
});

it("names a failed pgTAP test by its description", () => {
  expect(failedTests("not ok 7 - R3: a player cannot read another league")).toEqual([
    "pgTAP › R3: a player cannot read another league",
  ]);
});

it("names nothing in a log without a failed test", () => {
  expect(failedTests("Error: Process completed with exit code 1.\nok 3 - passes")).toEqual([]);
});
