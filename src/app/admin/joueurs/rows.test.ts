import { describe, expect, it } from "vitest";

import { momentLabel, sinceLabel } from "./rows";

describe("when a player was last seen", () => {
  // 00:30 in Paris.
  const now = new Date("2026-12-25T23:30:00Z");

  it("counts the days of the calendar in Paris, not blocks of 24 hours", () => {
    expect(sinceLabel("2026-12-25T23:05:00.000Z", now)).toBe("Aujourd'hui");
    expect(sinceLabel("2026-12-25T20:40:00.000Z", now)).toBe("Hier");
    expect(sinceLabel("2026-12-23T12:00:00.000Z", now)).toBe("Il y a 3 j");
  });

  it("gives the hour in Paris", () => {
    expect(momentLabel("2026-12-25T20:40:00.000Z", now)).toBe("hier à 21:40");
  });
});
