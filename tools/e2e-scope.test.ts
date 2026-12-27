import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

type Scope = { e2e: string; mode: string; specs: string };

/** Runs ci/e2e-scope.sh with the given lists of files instead of the GitHub API. */
const scope = (env: Record<string, string>): Scope => {
  const output = join(mkdtempSync(join(tmpdir(), "e2e-scope-")), "out");
  spawnSync("bash", ["ci/e2e-scope.sh"], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_RUN_ATTEMPT: "1", ...env },
  });
  const lines = readFileSync(output, "utf8").trim().split("\n");
  return Object.fromEntries(
    lines.map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]),
  ) as Scope;
};

const pr = (prFiles: string[], pushed?: string[], attempt = "1") =>
  scope({
    EVENT: "pull_request",
    PR_FILES: prFiles.join("\n"),
    ...(pushed ? { PUSHED_FILES: pushed.join("\n") } : {}),
    GITHUB_RUN_ATTEMPT: attempt,
  });

const SPEC = "e2e/home.spec.ts";
const OTHER_SPEC = "e2e/leagues.spec.ts";

it("runs the whole suite on the first push of a PR that touches the app", () => {
  expect(pr(["src/app/page.tsx", SPEC])).toEqual({ e2e: "true", mode: "full", specs: "" });
});

it("skips the suite when the PR touches no app, database or test file", () => {
  expect(pr(["AGENTS.md", "ci/agents/release.sh"], ["AGENTS.md"])).toEqual({
    e2e: "false",
    mode: "none",
    specs: "",
  });
});

// The e2e teardown runs this script in the CI too (e2e/teardown.ts): #2524 changed it without the
// suite and turned the next PRs red (#2734).
it("runs the whole suite when only the e2e cleanup script changes, on a PR and on main", () => {
  const cleanup = "ci/preprod/cleanup-e2e.sql";
  const full = { e2e: "true", mode: "full", specs: "" };
  expect(pr([cleanup])).toEqual(full);
  expect(pr([cleanup], [cleanup])).toEqual(full);
  expect(scope({ EVENT: "push", PR_FILES: cleanup })).toEqual(full);
});

it("skips the suite when only other scripts of ci/ change, on a PR and on main", () => {
  const others = ["ci/preprod/load-sql.sh", "ci/preprod/restore-ultimate.sql", "ci/db-log.sh"];
  expect(pr(others).mode).toBe("none");
  expect(scope({ EVENT: "push", PR_FILES: others.join("\n") }).mode).toBe("none");
});

it("runs only the changed spec files when the latest push touches e2e specs only", () => {
  expect(pr(["src/app/page.tsx", SPEC, OTHER_SPEC], [SPEC, OTHER_SPEC])).toEqual({
    e2e: "true",
    mode: "partial",
    specs: `${SPEC} ${OTHER_SPEC}`,
  });
});

it("runs the whole suite when the latest push touches src/ with a spec", () => {
  expect(pr(["src/app/page.tsx", SPEC], [SPEC, "src/app/page.tsx"]).mode).toBe("full");
});

it("runs the whole suite when the latest push touches supabase/ with a spec", () => {
  expect(
    pr(["supabase/migrations/1_x.sql", SPEC], [SPEC, "supabase/migrations/1_x.sql"]).mode,
  ).toBe("full");
});

it("runs the whole suite when the latest push changes an e2e helper shared by many specs", () => {
  expect(pr(["src/app/page.tsx", "e2e/fixtures.ts", SPEC], ["e2e/fixtures.ts", SPEC]).mode).toBe(
    "full",
  );
});

it("runs the whole suite when the latest push changes docs with a spec", () => {
  expect(pr(["src/app/page.tsx", SPEC, "AGENTS.md"], [SPEC, "AGENTS.md"]).mode).toBe("full");
});

it("runs the whole suite when a changed spec file no longer exists", () => {
  expect(pr(["src/app/page.tsx", "e2e/gone.spec.ts"], ["e2e/gone.spec.ts"]).mode).toBe("full");
});

it("runs the whole suite when the CI of a partial pass is run again before the merge", () => {
  expect(pr(["src/app/page.tsx", SPEC], [SPEC], "2").mode).toBe("full");
});

it("runs the whole suite when the files of the latest push cannot be read", () => {
  expect(pr(["src/app/page.tsx", SPEC], []).mode).toBe("full");
});

it("runs the whole suite on a push to main, even of a spec alone", () => {
  expect(scope({ EVENT: "push", PR_FILES: SPEC, PUSHED_FILES: SPEC })).toEqual({
    e2e: "true",
    mode: "full",
    specs: "",
  });
});
