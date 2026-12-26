import { describe, expect, it } from "vitest";

import { sanctionNotice, suspensionProgress, type Sanction } from "./sanction";

const sanction = (over: Partial<Sanction>): Sanction => ({
  id: "s",
  kind: "warning",
  reason: "Pseudo inapproprié",
  startsAt: new Date("2026-12-22T17:40:00Z"),
  endsAt: null,
  running: false,
  read: false,
  newPseudo: null,
  ...over,
});
const before = new Date("2026-12-10T10:00:00Z");

describe("what a sanctioned player is told", () => {
  it("tells nothing to a player without a sanction", () => {
    expect(sanctionNotice([])).toBeNull();
  });

  it("shows the yellow card until the player closed it", () => {
    const warning = sanction({});
    expect(sanctionNotice([warning])).toEqual({ kind: "warned", sanction: warning });
    expect(sanctionNotice([{ ...warning, read: true }])).toBeNull();
  });

  it("shows the running suspension, not the warning given while it runs", () => {
    const suspension = sanction({ id: "r", kind: "suspension", running: true, startsAt: before });
    expect(sanctionNotice([sanction({}), suspension])).toEqual({
      kind: "suspended",
      sanction: suspension,
    });
  });

  it("welcomes the player back once, when the suspension is over", () => {
    const over = sanction({ kind: "suspension" });
    expect(sanctionNotice([over])).toEqual({ kind: "back", sanction: over });
    expect(sanctionNotice([{ ...over, read: true }])).toBeNull();
  });

  it("never tells a message older than the latest one", () => {
    const old = sanction({ id: "old", startsAt: before });
    const closed = sanction({ id: "new", kind: "suspension", read: true });
    expect(sanctionNotice([old, closed])).toBeNull();
    expect(sanctionNotice([old, { ...closed, read: false }])).toMatchObject({ kind: "back" });
  });
});

describe("how far a suspension is", () => {
  const startsAt = new Date("2026-12-22T17:40:00Z");
  const week = { startsAt, endsAt: new Date("2026-12-29T17:40:00Z") };

  it("counts days of 24 hours from the start", () => {
    expect(suspensionProgress(week, new Date("2026-12-24T18:00:00Z"))).toEqual({
      day: 3,
      days: 7,
      daysLeft: 5,
    });
  });

  it("starts at day 1 and stays on the last day at the end", () => {
    expect(suspensionProgress(week, startsAt)).toEqual({ day: 1, days: 7, daysLeft: 7 });
    // The clock of the app may be a little behind or ahead of the one of the database.
    expect(suspensionProgress(week, new Date("2026-12-22T17:39:00Z"))?.day).toBe(1);
    expect(suspensionProgress(week, new Date("2026-12-29T17:41:00Z"))).toEqual({
      day: 7,
      days: 7,
      daysLeft: 1,
    });
  });

  it("counts 30 days across the change of hour", () => {
    const month = {
      startsAt: new Date("2027-03-10T12:00:00Z"),
      endsAt: new Date("2027-04-09T11:00:00Z"),
    };
    expect(suspensionProgress(month, new Date("2027-03-10T13:00:00Z"))?.days).toBe(30);
  });

  it("has no progress for good", () => {
    expect(suspensionProgress({ startsAt, endsAt: null }, startsAt)).toBeNull();
  });
});
