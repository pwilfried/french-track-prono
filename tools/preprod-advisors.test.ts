import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const lint = (key: string, level = "WARN") => ({
  name: "rls_disabled_in_public",
  title: "RLS Disabled in Public",
  level,
  detail: `Detail of ${key}`,
  remediation: "https://supabase.com/docs/lint",
  cache_key: key,
});

/** Runs ci/preprod/advisors.sh against a fake Supabase API and a fake gh; writes are only logged. */
function advisors(response: string, issueBodies = "") {
  const dir = mkdtempSync(join(tmpdir(), "preprod-advisors-"));
  writeFileSync(join(dir, "lints.json"), response);
  writeFileSync(join(dir, "issues.txt"), issueBodies);
  writeFileSync(join(dir, "curl"), `#!/usr/bin/env bash\ncat "${dir}/lints.json"\n`);
  writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash\ncat "${dir}/issues.txt"\n`);
  for (const f of ["curl", "gh"]) chmodSync(join(dir, f), 0o755);
  const run = spawnSync("bash", ["ci/preprod/advisors.sh"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      AGENTS_OWNER: "owner",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "",
      SUPABASE_ACCESS_TOKEN: "token",
      SUPABASE_PROJECT_REF: "ref",
      DRY_RUN: "1",
    },
  });
  return { status: run.status, out: run.stdout + run.stderr };
}
const lints = (...list: object[]) => JSON.stringify({ lints: list });

it("opens one issue for the new WARN and ERROR warnings, without a milestone (#1360)", () => {
  const { status, out } = advisors(
    lints(lint("a"), lint("b", "ERROR"), lint("c", "INFO"), lint("a")),
  );
  expect(status, out).toBe(0);
  expect(out.match(/DRY bot/g)).toHaveLength(1);
  expect(out).toContain("labels[]=supabase-advisors");
  expect(out.match(/Detail of a/g)).toHaveLength(1);
  expect(out).toContain("Detail of b");
  expect(out).not.toContain("Detail of c");
  expect(out).not.toContain("milestone");
});

it("reports only the warnings no earlier issue lists (#1360)", () => {
  const first = advisors(lints(lint("a"))).out;
  const known = first.match(/<!-- supabase-advisors:.*-->/)?.[0] ?? "";
  expect(known).not.toBe("");
  const again = advisors(lints(lint("a")), known);
  expect(again.status).toBe(0);
  expect(again.out).not.toContain("DRY bot");
  const next = advisors(lints(lint("a"), lint("b")), known).out;
  expect(next).toContain("Detail of b");
  expect(next).not.toContain("Detail of a");
});

it("does not tell the functions open to signed-in players, only those open to visitors (#1360)", () => {
  const players = {
    ...lint("players"),
    name: "authenticated_security_definer_function_executable",
  };
  expect(advisors(lints(players)).out).not.toContain("DRY bot");
  const visitors = { ...lint("visitors"), name: "anon_security_definer_function_executable" };
  const { out } = advisors(lints(players, visitors));
  expect(out).toContain("Detail of visitors");
  expect(out).not.toContain("Detail of players");
});

it("opens nothing when there is no warning (#1360)", () => {
  const { status, out } = advisors(lints());
  expect(status).toBe(0);
  expect(out).not.toContain("DRY bot");
});

it("fails on an answer that is not a list of warnings, rather than call it clean (#1360)", () => {
  expect(advisors('{"message":"Forbidden"}').status).not.toBe(0);
});
