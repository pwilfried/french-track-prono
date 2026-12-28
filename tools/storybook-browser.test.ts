import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

/** Runs the global setup of the Storybook tests, then prints « tests start », with a fake npx. */
function storybookSetup(env: Record<string, string>, { installs = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "storybook-browser-"));
  const calls = join(dir, "calls.txt");
  writeFileSync(
    join(dir, "npx"),
    `#!/usr/bin/env bash\necho "npx $*" >> "${calls}"\nexit ${installs ? 0 : 1}\n`,
  );
  chmodSync(join(dir, "npx"), 0o755);
  const script = `import("./.storybook/vitest.global-setup.ts").then((setup) => {
    setup.default();
    console.log("tests start");
  });`;
  // The variables that decide are the test's own: this file runs on an agent's runner and in CI.
  const inherited = { ...process.env, CI: "", CLAUDECODE: "", CHROMIUM_PATH: "" };
  const run = spawnSync(process.execPath, ["-e", script], {
    encoding: "utf8",
    env: { ...inherited, ...env, PATH: `${dir}:${process.env.PATH}` },
  });
  return {
    status: run.status,
    output: run.stdout + run.stderr,
    calls: existsSync(calls) ? readFileSync(calls, "utf8").trim().split("\n") : [],
  };
}

const AGENT_RUNNER = { CI: "true", CLAUDECODE: "1" };
const INSTALL = "npx playwright install chromium";

it("installs the browser before the tests, on an agent's runner and on a computer", () => {
  for (const env of [AGENT_RUNNER, {}]) {
    const { status, output, calls } = storybookSetup(env);
    expect(status).toBe(0);
    expect(output).toContain("tests start");
    expect(calls).toEqual([INSTALL]);
  }
});

it("says nothing ran, without blocking, when the browser cannot be installed", () => {
  const { status, output, calls } = storybookSetup(AGENT_RUNNER, { installs: false });
  expect(status).toBe(0);
  expect(output).toContain("NOT RUN: no Chromium");
  expect(output).not.toContain("tests start");
  expect(calls).toEqual([INSTALL]);
});

it("never skips the tests in the CI of a PR", () => {
  const { output, calls } = storybookSetup({ CI: "true" }, { installs: false });
  expect(output).toContain("tests start");
  expect(output).not.toContain("NOT RUN");
  expect(calls).toEqual([]);
});

it("installs nothing when CHROMIUM_PATH names another Chromium", () => {
  const { output, calls } = storybookSetup({ CHROMIUM_PATH: "/usr/bin/chromium" });
  expect(output).toContain("tests start");
  expect(calls).toEqual([]);
});
