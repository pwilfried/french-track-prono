import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { expect, it } from "vitest";

const DEPLOY = "Pre-production";

/**
 * A git repository with the demo files committed (the commit of the last pre-production deploy),
 * then a second commit that writes `changed`. A fake gh answers `gh run list` with `runs`
 * (a JSON array, or null for a failing gh). Runs ci/preprod/demo-changed.sh in it.
 */
function decide(
  changed: string[],
  runs: ((base: string) => { headSha: string; displayTitle: string }[]) | null,
  env: Record<string, string> = {},
) {
  const root = mkdtempSync(join(tmpdir(), "demo-changed-"));
  const repo = join(root, "repo");
  const bin = join(root, "bin");
  mkdirSync(repo);
  mkdirSync(bin);
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  git("init", "--quiet");
  git("config", "user.email", "ci@example.test");
  git("config", "user.name", "ci");
  for (const file of [
    "supabase/seed.sql",
    "supabase/preprod/demo.sql",
    "supabase/migrations/20261201000000_a.sql",
    "src/app/page.tsx",
  ]) {
    write(file, "-- v1\n");
  }
  git("add", "-A");
  git("commit", "--quiet", "-m", "deployed");
  const base = git("rev-parse", "HEAD");
  for (const file of changed) write(file, "-- v2\n");
  git("add", "-A");
  git("commit", "--quiet", "--allow-empty", "-m", "merged");

  const answer = join(root, "runs.json");
  if (runs) writeFileSync(answer, JSON.stringify(runs(base)));
  writeFileSync(
    join(bin, "gh"),
    runs
      ? `#!/usr/bin/env bash\ncat "${answer}"\n`
      : `#!/usr/bin/env bash\necho "HTTP 502" >&2\nexit 1\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  const run = spawnSync("bash", [resolve("ci/preprod/demo-changed.sh")], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PREPROD_DEMO_FORCE: "", ...env },
  });
  return { status: run.status, decision: run.stdout.trim(), log: run.stderr };
}

const lastDeploy = (base: string) => [{ headSha: base, displayTitle: DEPLOY }];

it("skips the demo set when only the app changed since the last deploy", () => {
  const { status, decision, log } = decide(["src/app/page.tsx"], lastDeploy);
  expect(status).toBe(0);
  expect(decision).toBe("skip");
  expect(log).toMatch(/demo set unchanged since .*: not reloaded/i);
});

it("skips the demo set when only a migration changed since the last deploy (#2084)", () => {
  const { decision } = decide(["supabase/migrations/20261220000000_b.sql"], lastDeploy);
  expect(decision).toBe("skip");
});

it.each([
  "supabase/seed.sql",
  "supabase/preprod/demo.sql",
  "supabase/preprod/history.sql",
  "ci/e2e-history-on",
  "ci/preprod/load-sql.sh",
  "ci/preprod/owner.sql",
])("loads the demo set when %s changed since the last deploy", (file) => {
  const { decision, log } = decide([file], lastDeploy);
  expect(decision).toBe("load");
  expect(log).toContain(file);
});

it("ignores the e2e passes: the base is the last real deploy", () => {
  const { decision } = decide(["src/app/page.tsx"], (base) => [
    { headSha: "0".repeat(40), displayTitle: "Pre-production e2e" },
    { headSha: base, displayTitle: DEPLOY },
  ]);
  expect(decision).toBe("skip");
});

it("loads when no successful deploy is found", () => {
  expect(decide(["src/app/page.tsx"], () => []).decision).toBe("load");
});

it("loads when GitHub does not answer", () => {
  const { decision, log } = decide(["src/app/page.tsx"], null);
  expect(decision).toBe("load");
  expect(log).toMatch(/loaded/i);
});

it("loads when the commit of the last deploy cannot be found", () => {
  const { decision } = decide(["src/app/page.tsx"], () => [
    { headSha: "f".repeat(40), displayTitle: DEPLOY },
  ]);
  expect(decision).toBe("load");
});

it("loads on a manual run, even when nothing changed", () => {
  const { decision } = decide(["src/app/page.tsx"], lastDeploy, { PREPROD_DEMO_FORCE: "true" });
  expect(decision).toBe("load");
});
