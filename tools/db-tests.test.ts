import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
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

/** Runs the whole suite with fake tools: the database logs `log`, then the adapter tests fail or not. */
function wholeSuite(log: string, { failing = true, docker = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "db-tests-"));
  const calls = join(dir, "calls.txt");
  writeFileSync(join(dir, "postgres.log"), log);
  for (const [name, body] of [
    ["supabase", `[ "$*" = "status -o json" ] && echo '{"API_URL":"http://127.0.0.1:54321"}'`],
    // As the real one, it gives the log of the container on stderr.
    [
      "docker",
      docker || `echo "docker $*" >> "${calls}"; [ "$1" = logs ] && cat "${dir}/postgres.log" >&2`,
    ],
    ["npm", ""],
    ["npx", failing ? "exit 3" : ""],
  ] as const) {
    writeFileSync(
      join(dir, name),
      `#!/usr/bin/env bash\n${body}\n${name === "npx" ? "" : "exit 0"}\n`,
    );
    chmodSync(join(dir, name), 0o755);
  }
  const run = spawnSync("bash", ["ci/db-tests.sh"], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
  });
  return {
    status: run.status,
    stdout: run.stdout,
    calls: existsSync(calls) ? readFileSync(calls, "utf8") : "",
  };
}

const at = "172.18.0.6 2026-12-23 00:59:37.123 UTC";
const postgresLog = [
  `${at} [41] authenticator@postgres ERROR:  canceling statement due to statement timeout`,
  `${at} [41] authenticator@postgres CONTEXT:  SQL function "ranking_totals" statement 1`,
  `${at} [41] authenticator@postgres STATEMENT:  select * from ranking_page($1)`,
  "\t  order by line_no",
  `${at} [42] postgres@postgres LOG:  duration: 2212.858 ms  statement: delete from auth.users`,
  "\t  where id in (select 'ERROR:  not one')",
  `${at} [43] postgres@postgres LOG:  process 43 still waiting for ShareLock on transaction 9 after 1000.1 ms`,
  `${at} [43] postgres@postgres DETAIL:  Process holding the lock: 42. Wait queue: 43.`,
  ` 2026-12-23 00:59:38.000 UTC [7] LOG:  cron job 5 completed: 1 row`,
  `${at} [44] authenticator@postgres ERROR:  unknown league 11111111-2222-3333-4444-555555555555`,
  `${at} [44] authenticator@postgres STATEMENT:  select join_league($1)`,
  `${at} [45] authenticator@postgres ERROR:  unknown league 99999999-2222-3333-4444-555555555555`,
].join("\n");

it("shows the slow queries, the lock waits and the errors of Postgres when a test fails (#2169)", () => {
  const { status, stdout, calls } = wholeSuite(postgresLog);

  expect(status).toBe(3);
  expect(calls).toContain("log_min_duration_statement");
  expect(calls).toContain("log_lock_waits");
  const lines = stdout.slice(stdout.indexOf("::group::Postgres log")).trim().split("\n");
  expect(lines.at(-1)).toBe("::endgroup::");
  const report = lines.join("\n");
  // Cut by a limit, slow or waiting for a lock: the whole entry, with its query.
  expect(report).toContain("canceling statement due to statement timeout");
  expect(report).toContain('SQL function "ranking_totals"');
  expect(report).toContain("select * from ranking_page($1)\n\t  order by line_no");
  expect(report).toContain(
    "duration: 2212.858 ms  statement: delete from auth.users\n\t  where id",
  );
  expect(report).toContain("still waiting for ShareLock");
  expect(report).toContain("Process holding the lock: 42");
  // The refusals the tests ask for: counted, without their query.
  expect(report).toMatch(/2 ERROR: {2}unknown league <id>/);
  expect(report).not.toContain("join_league");
  expect(report).not.toContain("cron job");
});

it("says nothing of the Postgres log when every test passes", () => {
  const { status, stdout } = wholeSuite(postgresLog, { failing: false });
  expect(status).toBe(0);
  expect(stdout).not.toContain("Postgres log");
});

it("keeps the result of the tests when the Postgres log cannot be read", () => {
  expect(wholeSuite("", { docker: "exit 1" }).status).toBe(3);
  expect(wholeSuite("", { docker: "exit 1", failing: false }).status).toBe(0);
});

// Break check of v0.72: the CI's log is public, and the Postgres log shows whole queries.
it("prints the Postgres log only in jobs that hold no secret", () => {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  expect(ci).toContain("npm run test:db");
  expect(ci).not.toMatch(/\bsecrets\b/);
  const others = readdirSync(".github/workflows")
    .filter((file) => file !== "ci.yml")
    .filter((file) =>
      /test:db|db-tests\.sh|db-log\.sh/.test(
        readFileSync(join(".github/workflows", file), "utf8").replace(/^\s*#.*$/gm, ""),
      ),
    );
  expect(others).toEqual([]);
});

it("reads the log of the local database only, never of a hosted one", () => {
  const { calls } = wholeSuite(postgresLog);
  const containers = calls.split("\n").filter((call) => call.startsWith("docker "));
  expect(containers.length).toBeGreaterThan(0);
  for (const call of containers) expect(call).toContain("supabase_db_french-track-prono");
});
