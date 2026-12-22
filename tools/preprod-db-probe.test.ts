import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { expect, it } from "vitest";

/**
 * Runs ci/preprod/db-probe.sh with a fake curl (the Management API). Each entry of `answers` is
 * one probe: a number of pg_cron startup timeouts, "down" (no answer) or "slow" (2 s, over the
 * 1 s limit). The last answer repeats.
 */
function probe(answers: (number | "down" | "slow")[], env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "db-probe-"));
  const count = join(dir, "count");
  writeFileSync(count, "");
  answers.forEach((answer, i) => writeFileSync(join(dir, `answer${i}`), String(answer)));
  writeFileSync(
    join(dir, "curl"),
    `#!/usr/bin/env bash
cat > "${dir}/query"
echo x >> "${count}"
n=$(($(wc -l < "${count}") - 1))
[ $n -lt ${answers.length} ] || n=${answers.length - 1}
a=$(cat "${dir}/answer$n")
case "$a" in
  down) echo "HTTP 544" >&2; exit 22 ;;
  slow) sleep 2; a=0 ;;
esac
printf '[{"startup_timeouts":%s}]' "$a"
`,
  );
  chmodSync(join(dir, "curl"), 0o755);
  const run = spawnSync("bash", [resolve("ci/preprod/db-probe.sh")], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      SUPABASE_ACCESS_TOKEN: "token",
      SUPABASE_PROJECT_REF: "preprodref",
      PROBE_MAX_SECONDS: "1",
      PROBE_WAIT: "0",
      PROBE_POLL: "0",
      ...env,
    },
  });
  return {
    status: run.status,
    output: run.stdout + run.stderr,
    probes: readFileSync(count, "utf8").split("\n").filter(Boolean).length,
    query: readFileSync(join(dir, "query"), "utf8"),
  };
}

it("lets the pass start when a short read is fast and no pg_cron job failed to start", () => {
  const { status, output, query } = probe([0]);
  expect(status).toBe(0);
  expect(output).toContain("Pre-production database ready");
  expect(query).toContain("job startup timeout");
});

it.each([
  [[2], "2 pg_cron job(s) failed to start"],
  [["down"], "no answer from the database"],
  [["slow"], "more than 1 s"],
] as const)(
  "stops with the preprod-db-slow annotation on a starved database (%s)",
  (answers, why) => {
    const { status, output } = probe([...answers]);
    expect(status).toBe(1);
    expect(output).toContain("::error title=preprod-db-slow::");
    expect(output).toContain(why);
  },
);

it("waits for the database rather than failing at once", () => {
  const { status, probes, output } = probe(["down", 4, 0], { PROBE_WAIT: "10" });
  expect(status).toBe(0);
  expect(probes).toBe(3);
  expect(output).toContain("next probe in 0s");
});

it("gives up once the wait is over", () => {
  const { status, probes } = probe(["down"], { PROBE_WAIT: "0" });
  expect(status).toBe(1);
  expect(probes).toBe(1);
});
