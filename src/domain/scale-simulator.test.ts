import { describe, expect, it } from "vitest";

import { SCALE_EXAMPLES, simulateScale } from "./scale-simulator";
import { DEFAULT_RULES, type ScoringRules } from "./scoring";

const totals = (rules: Partial<ScoringRules> = {}) =>
  Object.fromEntries(
    SCALE_EXAMPLES.map((example) => [
      example,
      simulateScale(example, { ...DEFAULT_RULES, ...rules }),
    ]),
  );

describe("simulateScale", () => {
  it("counts each example with the default scale", () => {
    // perfect: 3 × 3 + 3, odds (2 + 3 + 5) × 3, flair 2. swapped: 3 + 1 + 1, odds 6 + 6 + 10.
    // twoOff: 1, odds 3 × 1, mark 5. nearMark: 3, odds 2 × 3, mark 2.
    expect(totals()).toEqual({ perfect: 44, swapped: 27, twoOff: 9, nearMark: 11 });
  });

  it("loses the coup de flair when its threshold or its minimum of predictions excludes it", () => {
    expect(totals({ flairThreshold: 0.05 }).perfect).toBe(42);
    expect(totals({ flairMinPlayers: 21 }).perfect).toBe(42);
  });

  it.each(Object.keys(DEFAULT_RULES) as (keyof ScoringRules)[])(
    "has an example that shows the effect of %s",
    (rule) => {
      const changed = rule === "flairMinPlayers" ? 100 : 0;
      expect(totals({ [rule]: changed })).not.toEqual(totals());
    },
  );
});
