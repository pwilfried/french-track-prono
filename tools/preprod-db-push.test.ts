import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { expect, it } from "vitest";

const CONNECTION_ERROR =
  "Connecting to remote database...\nfailed to connect to postgres: failed to connect to `host=aws-0-eu-west-3.pooler.supabase.com user=postgres.ref database=postgres`: server error (FATAL: (EAUTHQUERY) auth_query secret check timed out (SQLSTATE XX000))";
const MIGRATION_ERROR =
  'Applying migration 20261220000000_x.sql...\nERROR: column "emoji" does not exist (SQLSTATE 42703)\nAt statement 0: alter table leagues drop column emoji';

/**
 * Runs ci/preprod/db-push.sh with a fake supabase that prints the given log and fails, once per
 * entry of `failures`, then succeeds. Returns the number of pushes and what the script printed.
 */
function push(failures: string[], { apiFails = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "db-push-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const calls = join(root, "calls");
  writeFileSync(calls, "");
  failures.forEach((log, i) => writeFileSync(join(root, `fail${i}`), log));
  writeFileSync(
    join(bin, "supabase"),
    `#!/usr/bin/env bash
echo "$*" >> "${calls}"
n=$(($(wc -l < "${calls}") - 1))
if [ -f "${root}/fail$n" ]; then cat "${root}/fail$n"; exit 1; fi
echo "Finished supabase db push."
`,
  );
  chmodSync(join(bin, "supabase"), 0o755);
  // The Management API (ci/preprod/load-sql.sh): records each query it receives.
  const queries = join(root, "queries");
  writeFileSync(queries, "");
  writeFileSync(
    join(bin, "curl"),
    `#!/usr/bin/env bash
cat >> "${queries}"
${apiFails ? 'echo "HTTP 544" >&2; exit 22' : "echo '[]'"}
`,
  );
  chmodSync(join(bin, "curl"), 0o755);
  const run = spawnSync("bash", [resolve("ci/preprod/db-push.sh")], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      SUPABASE_DB_PASSWORD: "s3cret-password",
      DB_PUSH_RETRY_DELAY: "0",
      SUPABASE_ACCESS_TOKEN: "token",
      SUPABASE_PROJECT_REF: "preprodref",
    },
  });
  const args = readFileSync(calls, "utf8").trim().split("\n").filter(Boolean);
  return {
    status: run.status,
    pushes: args.length,
    args,
    output: run.stdout + run.stderr,
    queries: readFileSync(queries, "utf8"),
  };
}

it("pushes the migrations once when it works", () => {
  const { status, pushes, args } = push([]);
  expect(status).toBe(0);
  expect(pushes).toBe(1);
  expect(args[0]).toBe("db push --remote --yes --password s3cret-password");
});

it("tries once more after a connection error, then succeeds", () => {
  const { status, pushes, output } = push([CONNECTION_ERROR]);
  expect(status).toBe(0);
  expect(pushes).toBe(2);
  expect(output).toMatch(/one more try/);
});

it("never retries a migration error", () => {
  const { status, pushes, output } = push([MIGRATION_ERROR]);
  expect(status).not.toBe(0);
  expect(pushes).toBe(1);
  expect(output).toMatch(/no retry/);
});

it("tries only once more: two connection errors fail", () => {
  const { status, pushes } = push([CONNECTION_ERROR, CONNECTION_ERROR]);
  expect(status).not.toBe(0);
  expect(pushes).toBe(2);
});

it("slows the pg_cron jobs of pre-production down after the migrations (#2084)", () => {
  const { status, queries } = push([]);
  expect(status).toBe(0);
  expect(queries).toContain("cron.alter_job");
  expect(queries).toContain("('push-notifications', '*/5 * * * *')");
  expect(queries).toContain("('manager-rounds', '*/5 * * * *')");
  expect(queries).toContain("('joker-cuts', '*/5 * * * *')");
  expect(queries).toContain("('manager-lineup-carry-over', '*/15 * * * *')");
});

it("slows the pg_cron jobs down after a push that needed a second try", () => {
  const { status, queries } = push([CONNECTION_ERROR]);
  expect(status).toBe(0);
  expect(queries).toContain("cron.alter_job");
});

it("does not touch the pg_cron jobs when the migrations failed", () => {
  expect(push([MIGRATION_ERROR]).queries).toBe("");
});

it("goes on with a warning when the pg_cron jobs could not be slowed down", () => {
  const { status, output } = push([], { apiFails: true });
  expect(status).toBe(0);
  expect(output).toMatch(/::warning::The pg_cron jobs keep their schedules/);
});

it("never prints the command nor the password", () => {
  for (const failures of [[], [CONNECTION_ERROR], [MIGRATION_ERROR]]) {
    expect(push(failures).output).not.toContain("s3cret-password");
  }
});

it("is what preprod.yml runs to apply the migrations", () => {
  const workflow = readFileSync(".github/workflows/preprod.yml", "utf8");
  expect(workflow).toContain("run: ci/preprod/db-push.sh");
  expect(workflow).not.toMatch(/supabase db push/);
});
