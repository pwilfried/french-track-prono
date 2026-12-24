import { describe, expect, it } from "vitest";

import { dayIndexes, lockInstant, stadiumInstant, suggestDayCuts } from "./program-time";

describe("program time", () => {
  it("converts a stadium time to an instant, summer and winter", () => {
    expect(stadiumInstant("2027-06-28", "15:30", "Europe/London")).toBe("2027-06-28T14:30:00.000Z");
    expect(stadiumInstant("2027-01-10", "15:30", "Europe/Paris")).toBe("2027-01-10T14:30:00.000Z");
    expect(stadiumInstant("2027-06-28", "15:30", "America/New_York")).toBe(
      "2027-06-28T19:30:00.000Z",
    );
  });

  it("rejects an invalid date, time or zone", () => {
    expect(stadiumInstant("2027-02-30", "15:30", "Europe/Paris")).toBeNull();
    expect(stadiumInstant("2027-06-28", "25:30", "Europe/Paris")).toBeNull();
    expect(stadiumInstant("2027-06-28", "15:30", "Nowhere/City")).toBeNull();
  });

  it("locks 5 minutes before the start by default", () => {
    expect(lockInstant("2027-06-28T14:30:00.000Z")).toBe("2027-06-28T14:25:00.000Z");
  });

  it("suggests the cut where times go back, and numbers the days", () => {
    const cuts = suggestDayCuts(["10:00", "18:00", null, "09:30", "12:00"]);
    expect(cuts).toEqual([3]);
    expect(dayIndexes(5, cuts)).toEqual([0, 0, 0, 1, 1]);
  });
});
