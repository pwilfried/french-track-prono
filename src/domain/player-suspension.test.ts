import { describe, expect, it } from "vitest";

import { SANCTION_REASON_MAX, sanctionReason, suspensionEnd } from "./player-suspension";

describe("the reason of a sanction", () => {
  it("is kept without its stray spaces", () => {
    expect(sanctionReason("  Spam dans une ligue ")).toBe("Spam dans une ligue");
    expect(sanctionReason("a".repeat(SANCTION_REASON_MAX))).toHaveLength(SANCTION_REASON_MAX);
  });

  it.each(["", "   ", "a".repeat(SANCTION_REASON_MAX + 1)])("refuses %j", (text) => {
    expect(sanctionReason(text)).toBeNull();
  });
});

describe("the end of a suspension", () => {
  const now = new Date("2026-12-26T16:00:00Z");

  it("comes 7 or 30 days later, to the minute", () => {
    expect(suspensionEnd("7_days", now)).toEqual(new Date("2027-01-02T16:00:00Z"));
    expect(suspensionEnd("30_days", now)).toEqual(new Date("2027-01-25T16:00:00Z"));
  });

  it("never comes for good", () => {
    expect(suspensionEnd("for_good", now)).toBeNull();
  });
});
