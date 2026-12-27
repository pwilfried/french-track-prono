import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { accountsLeft, KEPT_FOR_A_MEASUREMENT } from "../e2e/accounts-left";

describe("accounts left after an end-to-end run", () => {
  it("does not count the player of a speed measurement that the pre-production cleanup keeps", () => {
    expect(readFileSync("ci/preprod/cleanup-e2e.sql", "utf8")).toContain(KEPT_FOR_A_MEASUREMENT);
    expect(accountsLeft(true)).toContain(KEPT_FOR_A_MEASUREMENT);
  });

  it("counts every test account locally and in the CI of a PR", () => {
    expect(accountsLeft(false)).toContain("e2e-%@example.test");
    expect(accountsLeft(false)).not.toContain("e2e-perf-");
  });
});
