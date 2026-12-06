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

it("picks a partial pass when e2e/ changed with docs, agents or workflows only", () => {
  expect(
    mode([
      "e2e/a.spec.ts",
      "ci/agents/release.sh",
      ".github/workflows/preprod.yml",
      "AGENTS.md",
      "docs/SETUP.md",
    ]),
  ).toBe("partial");
});

it("picks the full suite when only docs or agents changed", () => {
  expect(mode(["AGENTS.md", "ci/agents/release.sh"])).toBe("full");
});

it("picks the full suite when the database changed with a test", () => {
  expect(mode(["e2e/a.spec.ts", "supabase/migrations/1_x.sql"])).toBe("full");
});
