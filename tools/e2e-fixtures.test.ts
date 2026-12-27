import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const e2e = join(__dirname, "..", "e2e");
const specs = readdirSync(e2e).filter((file) => file.endsWith(".spec.ts"));

// The `test` of Playwright itself would skip the wait for hydration of e2e/fixtures.ts (#1526).
const PLAYWRIGHT_TEST = /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*"@playwright\/test"/;

// Accounts the clean-up keeps for 5 hours: the player of a speed measurement (perf/pages.spec.ts,
// ci/preprod/cleanup-e2e.sql). One made by a spec would fail the teardown of its shard.
const SPEED_PLAYER = /newPlayer\(\s*["'`]perf["'`-]|e2e-perf-/;

describe("the end-to-end specs", () => {
  it.each(specs)("%s takes its test from the shared fixtures", (file) => {
    const source = readFileSync(join(e2e, file), "utf8");
    expect(source).not.toMatch(PLAYWRIGHT_TEST);
    expect(source).toMatch(/from "\.\/(fixtures|manager-season)"/);
  });

  it.each(specs)("%s leaves the account name of the speed measurement alone", (file) => {
    expect(readFileSync(join(e2e, file), "utf8")).not.toMatch(SPEED_PLAYER);
  });
});
