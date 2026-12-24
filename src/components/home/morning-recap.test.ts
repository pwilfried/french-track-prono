import { describe, expect, it } from "vitest";

import { raceMarks } from "./morning-recap";

describe("raceMarks", () => {
  it("puts the player alone in front when first in the league", () => {
    expect(raceMarks(null)).toEqual({ me: 90, ahead: null });
  });

  it("keeps the player behind the one in front, more as the gap grows, and never off the track", () => {
    const near = raceMarks(1);
    const far = raceMarks(500);
    expect(near.me).toBeLessThan(near.ahead!);
    expect(far.me).toBeLessThan(near.me);
    expect(far.me).toBeGreaterThan(0);
  });
});
