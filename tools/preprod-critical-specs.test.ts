import { existsSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

/** The critical journeys replayed against pre-production before each tag (#1591). */
const specs = readFileSync("ci/preprod/critical-specs.txt", "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line !== "" && !line.startsWith("#"));

it("lists only existing e2e spec files, once each", () => {
  expect(specs.length).toBeGreaterThan(0);
  for (const spec of specs) {
    expect(spec).toMatch(/^e2e\/[A-Za-z0-9_./-]+\.spec\.ts$/);
    expect(existsSync(spec), spec).toBe(true);
  }
  expect(new Set(specs).size).toBe(specs.length);
});

it("keeps the pre-production pass short: 20 spec files at most", () => {
  expect(specs.length).toBeLessThanOrEqual(20);
});

it("keeps the journeys whose hosted settings differ from local Supabase", () => {
  expect(specs).toEqual(
    expect.arrayContaining(["e2e/sign-up.spec.ts", "e2e/admin-second-factor.spec.ts"]),
  );
});

it("runs the critical journeys by default and the whole suite only when asked", () => {
  const workflow = readFileSync(".github/workflows/preprod-e2e.yml", "utf8");
  expect(workflow).toContain("ci/preprod/critical-specs.txt");
  expect(workflow).toContain('[ "$FULL" = true ] || scope=');
  expect(readFileSync(".github/workflows/preprod.yml", "utf8")).toContain(
    "full: ${{ inputs.full }}",
  );
});
