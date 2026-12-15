import { spawnSync } from "node:child_process";

import { expect, it } from "vitest";

/** The new migrations of a PR that ci/agents/lib.sh refuses against main's (#1654). */
function clashes(onMain: string[], mine: string[]) {
  const run = spawnSync(
    "bash",
    ["-c", '. ci/agents/lib.sh; migration_clashes "$1"', "_", onMain.join("\n")],
    {
      input: mine.join("\n"),
      encoding: "utf8",
      env: { ...process.env, GITHUB_REPOSITORY: "owner/repo" },
    },
  );
  expect(run.status).toBe(0);
  return run.stdout.split("\n").filter(Boolean);
}

const main = ["20261214180000_a.sql", "20261214190000_draft_competition_results.sql"];

it("refuses a new migration with the number of one of main", () => {
  expect(clashes(main, ["20261214190000_spy_trend_leaders.sql"])).toEqual([
    "20261214190000_spy_trend_leaders.sql\tsame",
  ]);
});

it("refuses two new migrations with the same number", () => {
  expect(clashes(main, ["20261214200000_a.sql", "20261214200000_b.sql"])).toEqual([
    "20261214200000_b.sql\tsame",
  ]);
});

it("refuses a new migration older than main's last one", () => {
  expect(clashes(main, ["20261214185000_late.sql"])).toEqual(["20261214185000_late.sql\tolder"]);
});

it("accepts new migrations after main's last one and edits of main's own", () => {
  expect(
    clashes(main, ["20261214200000_a.sql", "20261214210000_b.sql", "20261214180000_a.sql"]),
  ).toEqual([]);
});
