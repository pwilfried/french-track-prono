import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const SPEC = "e2e/not-found.spec.ts";

/** Runs ci/e2e-local.sh with fake tools that write down their calls. */
function e2eLocal(
  args: string[],
  { running = true, browser = true, passing = true, env = {} as Record<string, string> } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-local-"));
  const calls = join(dir, "calls.txt");
  const fake = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  const log = (name: string) => `echo "${name} $*" >> "${calls}"`;
  fake(
    "supabase",
    `if [ "$1" = status ]; then
  echo '{"API_URL":"http://127.0.0.1:54321","ANON_KEY":"anon","SERVICE_ROLE_KEY":"service"}'
  exit ${running ? 0 : 1}
fi
${log("supabase")}`,
  );
  fake("psql", log("psql"));
  fake("npm", `${log("npm")}\necho "url=$NEXT_PUBLIC_SUPABASE_URL" >> "${calls}"`);
  fake(
    "npx",
    `${log("npx")}
if [ "$2" = install ]; then exit ${browser ? 0 : 1}; fi
echo "target=\${E2E_BASE_URL:-local} key=$SUPABASE_SERVICE_ROLE_KEY" >> "${calls}"
exit ${passing ? 0 : 1}`,
  );
  const run = spawnSync("bash", ["ci/e2e-local.sh", ...args], {
    encoding: "utf8",
    env: { ...process.env, ...env, PATH: `${dir}:${process.env.PATH}` },
  });
  return {
    status: run.status,
    output: run.stdout + run.stderr,
    calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
  };
}

it("rebuilds the database, builds the app, then runs only the spec files it is given", () => {
  const { status, calls } = e2eLocal([SPEC]);
  expect(status).toBe(0);
  const order = ["supabase db reset", "npm run build", `npx playwright test ${SPEC}`];
  expect(calls.filter((call) => order.includes(call))).toEqual(order);
  expect(calls).toContain("url=http://127.0.0.1:54321");
  expect(calls).toContain("target=local key=service");
});

it("fails when the spec fails", () => {
  expect(e2eLocal([SPEC], { passing: false }).status).not.toBe(0);
});

it("never targets a deployed app, even when the environment names one", () => {
  const { calls } = e2eLocal([SPEC], { env: { E2E_BASE_URL: "https://preprod.example.test" } });
  expect(calls).toContain("target=local key=service");
});

it("refuses anything but existing spec files", () => {
  for (const args of [[], ["--shard=1/3"], ["e2e/missing.spec.ts"], ["e2e/players.ts"]]) {
    const { status, calls } = e2eLocal(args);
    expect(status).toBe(2);
    expect(calls).toEqual([]);
  }
});

it("says nothing ran, without blocking, when no local Supabase is running", () => {
  const { status, output, calls } = e2eLocal([SPEC], { running: false });
  expect(status).toBe(0);
  expect(output).toContain("NOT RUN: no local Supabase here");
  expect(calls).toEqual([]);
});

it("says nothing ran, without blocking, when the browser cannot be installed", () => {
  const { status, output, calls } = e2eLocal([SPEC], { browser: false });
  expect(status).toBe(0);
  expect(output).toContain("NOT RUN: no Chromium");
  expect(calls).toEqual(["npx playwright install chromium"]);
});
