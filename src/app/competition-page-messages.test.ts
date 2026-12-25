import { describe, expect, it } from "vitest";

import { messages } from "./messages.fr";

const when = messages.competitionPage.when;
// Friday 17 July 2026, 12:00 in Paris.
const now = new Date("2026-07-17T10:00:00Z");

describe("competitionPage.when", () => {
  it("says this evening for a lock later today from 18:00", () => {
    expect(when("2026-07-17T18:30:00Z", now)).toBe("ce soir à 20:30");
  });

  it("says today for a lock earlier in the day", () => {
    expect(when("2026-07-17T12:00:00Z", now)).toBe("aujourd'hui à 14:00");
  });

  it("says tomorrow for a lock the next day", () => {
    expect(when("2026-07-18T16:05:00Z", now)).toBe("demain à 18:05");
  });

  it("names the weekday within the week", () => {
    expect(when("2026-07-20T18:30:00Z", now)).toBe("lundi à 20:30");
  });

  it("writes the date a week ahead or more", () => {
    expect(when("2026-07-25T18:30:00Z", now)).toBe("samedi 25 juillet à 20:30");
  });
});
