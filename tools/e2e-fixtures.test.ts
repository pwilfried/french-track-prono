import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const e2e = join(__dirname, "..", "e2e");
const specs = readdirSync(e2e).filter((file) => file.endsWith(".spec.ts"));

// The `test` of Playwright itself would skip the wait for hydration of e2e/fixtures.ts (#1526).
const PLAYWRIGHT_TEST = /import\s*\{[^}]*\btest\b[^}]*\}\s*from\s*"@playwright\/test"/;

describe("the end-to-end specs", () => {
  it.each(specs)("%s takes its test from the shared fixtures", (file) => {
    const source = readFileSync(join(e2e, file), "utf8");
    expect(source).not.toMatch(PLAYWRIGHT_TEST);
    expect(source).toMatch(/from "\.\/(fixtures|manager-season)"/);
  });
});
