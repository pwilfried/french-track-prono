import { spawnSync } from "node:child_process";

import { expect, it } from "vitest";

const mode = (files: string[]) =>
  spawnSync("bash", ["ci/agents/e2e-rerun-mode.sh"], {
    encoding: "utf8",
    input: files.join("\n"),
  }).stdout.trim();

it("picks a partial pass when only e2e/ files changed", () => {
  expect(mode(["e2e/a.spec.ts", "e2e/players.ts"])).toBe("partial");
});

it("picks the full suite when an e2e/ file changed with an app file", () => {
  expect(mode(["e2e/a.spec.ts", "src/app/page.tsx"])).toBe("full");
});

it("picks nothing when no file changed", () => {
  expect(mode([])).toBe("none");
});
