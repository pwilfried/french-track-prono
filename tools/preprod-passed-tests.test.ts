import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

/**
 * Runs ci/preprod/passed-tests.sh against a fake gh: the job list of run 777 and the log of each
 * job, or an HTTP error (#1527).
 */
function passedTests({ logs, jobsError }: { logs: Record<number, string>; jobsError?: string }) {
  const dir = mkdtempSync(join(tmpdir(), "passed-tests-"));
  const jobs = Object.keys(logs).map((id) => ({ id: Number(id), name: "e2e / E2E suite" }));
  writeFileSync(
    join(dir, "jobs.json"),
    JSON.stringify({ jobs: [...jobs, { id: 1, name: "Deploy" }] }),
  );
  for (const [id, log] of Object.entries(logs)) writeFileSync(join(dir, `log-${id}`), log);
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case $2 in
  */runs/777/jobs*) ${jobsError ? `echo "${jobsError}" >&2; exit 1` : `jq -r "$4" "${dir}/jobs.json"`} ;;
  */jobs/*/logs) id=\${2%/logs}; id=\${id##*/}
    [ "$(cat "${dir}/log-$id")" = HTTP403 ] && { echo "gh: Resource not accessible by integration (HTTP 403)" >&2; exit 1; }
    cat "${dir}/log-$id" ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  return spawnSync("bash", ["ci/preprod/passed-tests.sh", "777"], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: "owner/repo" },
  });
}

it("lists the tests that passed in the failed run, once each", () => {
  const run = passedTests({
    logs: {
      5: "  ✓  1 [chromium] › e2e/a.spec.ts:7:1 › signs up (3s)\n  ✘  2 [chromium] › e2e/b.spec.ts:9:1 › fails\n",
      6: "  ✓  3 e2e/c.spec.ts:12:1 › ranks\n  ✓  4 [chromium] › e2e/a.spec.ts:7:1 › signs up\n",
    },
  });
  expect(run.status).toBe(0);
  expect(run.stdout.trim().split("\n")).toEqual(["e2e/a.spec.ts:7", "e2e/c.spec.ts:12"]);
});

it("fails with GitHub's error when a job log cannot be read", () => {
  const run = passedTests({ logs: { 5: "HTTP403" } });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain("Cannot read the log of job 5 (run 777)");
  expect(run.stderr).toContain("HTTP 403");
  expect(run.stdout).toBe("");
});

it("fails with GitHub's error when the jobs of the run cannot be listed", () => {
  const run = passedTests({ logs: { 5: "" }, jobsError: "gh: Not Found (HTTP 404)" });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain("Cannot list the jobs of run 777: gh: Not Found (HTTP 404)");
});

it("fails rather than rerun the whole suite when the log holds no passed test", () => {
  const run = passedTests({ logs: { 5: "  ✘  1 [chromium] › e2e/b.spec.ts:9:1 › fails\n" } });
  expect(run.status).not.toBe(0);
  expect(run.stderr).toContain("No passed test in the log of run 777");
});
