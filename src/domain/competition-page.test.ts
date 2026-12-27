import { describe, expect, it } from "vitest";

import {
  bigCountdownParts,
  competitionPhase,
  countdownTarget,
  lastFinished,
} from "./competition-page";
import type { EventSummary } from "./event";

const now = new Date("2026-07-17T18:00:00Z");
const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

function event(slug: string, lockInHours: number, extra: Partial<EventSummary> = {}): EventSummary {
  return {
    id: slug,
    slug,
    discipline: "100 m",
    gender: "F",
    startsAt: at(lockInHours),
    lockAt: at(lockInHours),
    isFeatured: false,
    status: lockInHours > 0 ? "upcoming" : "finished",
    round: "final",
    ...extra,
  };
}

describe("competitionPhase", () => {
  it("has no program while no event is published", () => {
    expect(competitionPhase([], now)).toBe("noProgram");
  });

  it("is open while one event still takes predictions", () => {
    expect(competitionPhase([event("a", -2), event("b", 3)], now)).toBe("open");
  });

  it("is over when the only event left was cancelled before its lock (#2302)", () => {
    const cancelled = event("b", 3, { cancellation: { reason: "weather", note: null } });
    expect(competitionPhase([event("a", -2), cancelled], now)).toBe("over");
    expect(countdownTarget([event("a", -2), cancelled], new Set(), now)).toBeNull();
  });

  it("is over once every event is locked", () => {
    expect(competitionPhase([event("a", -2), event("b", -1)], now)).toBe("over");
  });
});

describe("countdownTarget", () => {
  const events = [event("late", 5), event("past", -1), event("soon", 1), event("next", 2)];

  it("aims at the first open event the player has not predicted", () => {
    expect(countdownTarget(events, new Set(["soon"]), now)).toEqual({
      event: events[3],
      allPosed: false,
    });
  });

  it("aims at the next lock once every open event is predicted", () => {
    expect(countdownTarget(events, new Set(["soon", "next", "late"]), now)).toEqual({
      event: events[2],
      allPosed: true,
    });
  });

  it("aims at the next lock for a visitor, who has predicted nothing", () => {
    expect(countdownTarget(events, new Set(), now)?.event.slug).toBe("soon");
  });

  it("has no target once every event is locked", () => {
    expect(countdownTarget([event("past", -1)], new Set(), now)).toBeNull();
  });
});

describe("lastFinished", () => {
  it("lists the finished events, the latest first, at most the count", () => {
    const events = [
      event("first", -5),
      event("second", -3),
      event("third", -2),
      event("live", -1, { status: "live" }),
      event("last", -1.5),
    ];
    expect(lastFinished(events, 3).map((e) => e.slug)).toEqual(["last", "third", "second"]);
  });
});

describe("bigCountdownParts", () => {
  it("shows days, hours and minutes a day ahead or more", () => {
    expect(bigCountdownParts(12 * 86_400 + 4 * 3_600 + 37 * 60 + 5)).toEqual([
      { unit: "days", value: 12 },
      { unit: "hours", value: 4 },
      { unit: "minutes", value: 37 },
    ]);
  });

  it("shows hours and minutes within a day", () => {
    expect(bigCountdownParts(4 * 3_600 + 37 * 60)).toEqual([
      { unit: "hours", value: 4 },
      { unit: "minutes", value: 37 },
    ]);
  });

  it("shows minutes and seconds within the last hour", () => {
    expect(bigCountdownParts(48 * 60 + 12)).toEqual([
      { unit: "minutes", value: 48 },
      { unit: "seconds", value: 12 },
    ]);
  });
});
