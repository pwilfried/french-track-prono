import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

/** Runs ci/db-tests.sh with a fake Supabase CLI that writes down its calls. */
function dbTests(args: string[], { running = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "db-tests-"));
  const calls = join(dir, "calls.txt");
  writeFileSync(
    join(dir, "supabase"),
    `#!/usr/bin/env bash
[ "$1" = status ] && exit ${running ? 0 : 1}
echo "$*" >> "${calls}"
`,
  );
  chmodSync(join(dir, "supabase"), 0o755);
  const run = spawnSync("bash", ["ci/db-tests.sh", ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
  });
  return {
    status: run.status,
    stderr: run.stderr,
    calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
  };
}

it("rebuilds the database, then runs only the pgTAP files it is given", () => {
  const { status, calls } = dbTests(["supabase/tests/leagues.test.sql"]);
  expect(status).toBe(0);
  expect(calls).toEqual(["db reset", "test db supabase/tests/leagues.test.sql"]);
});

it("refuses an option: --remote would reach a hosted database", () => {
  for (const option of ["--remote", "--remote=prod", "--yes"]) {
    const { status, calls } = dbTests([option]);
    expect(status).not.toBe(0);
    expect(calls).toEqual([]);
  }
});

it("says the CI runs these tests when no local Supabase is running", () => {
  const { status, stderr, calls } = dbTests([], { running: false });
  expect(status).not.toBe(0);
  expect(stderr).toContain("No local Supabase here");
  expect(calls).toEqual([]);
});
