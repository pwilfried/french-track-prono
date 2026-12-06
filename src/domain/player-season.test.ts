import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { averageCurve, seasonStats, type SeasonLine } from "./player-season";

const line = (
  id: string,
  day: number,
  points: number,
  reasons: SeasonLine["reasons"] = [],
  family: SeasonLine["family"] = "sprint",
): SeasonLine => ({
  eventId: id,
  eventStartsAt: new Date(Date.UTC(2026, 7, day)).toISOString(),
  points,
  reasons,
  discipline: "100 m",
  gender: "F",
  family,
});

describe("season stats of the profile", () => {
  const lines = [
    line("a", 1, 12, [{ kind: "exact", slot: 1 }, { kind: "perfect_podium" }]),
    line("b", 2, 0, [], "middle"),
    line("c", 3, 5, [{ kind: "exact", slot: 1 }], "middle"),
    line("d", 4, 3, [{ kind: "odds", slot: 1, odds: 6, multiplier: 2, points: 3 }], "throws"),
  ];

  it("counts perfect podiums, winners and success", () => {
    expect(seasonStats(lines, 6)).toMatchObject({
      predictions: 6,
      perfectPodiums: 1,
      winners: 2,
      successRate: 75,
      bestStreak: 2,
    });
  });

  it("draws the cumulative points in the order of the events", () => {
    expect(seasonStats(lines, 4).curve.map((p) => p.total)).toEqual([12, 12, 17, 20]);
  });

  it("gives each point of the curve its event, date, points and main reason", () => {
    const curve = seasonStats(lines, 4).curve;
    expect(curve[0]).toEqual({
      eventId: "a",
      startsAt: lines[0]!.eventStartsAt,
      discipline: "100 m",
      gender: "F",
      points: 12,
      total: 12,
      reason: { kind: "perfect_podium" },
    });
    expect(curve[1]).toMatchObject({ points: 0, total: 12, reason: null });
    expect(curve[2]?.reason).toEqual({ kind: "exact", slot: 1 });
  });

  it("picks the strongest reason of an event", () => {
    const reasons: SeasonLine["reasons"] = [
      { kind: "on_podium", slot: 2 },
      { kind: "exact", slot: 3 },
      { kind: "exact", slot: 2 },
    ];
    expect(seasonStats([line("x", 1, 9, reasons)], 1).curve[0]?.reason).toEqual({
      kind: "exact",
      slot: 2,
    });
  });

  it("keeps the best shot with its perfect podium and its odds", () => {
    expect(seasonStats(lines, 4).bestShot).toMatchObject({
      eventId: "a",
      perfect: true,
      odds: null,
    });
    const withOdds = seasonStats([line("x", 1, 2), lines[3]!], 2).bestShot;
    expect(withOdds).toMatchObject({ eventId: "d", odds: 6 });
  });

  it("gives empty stats before the first computed event", () => {
    expect(seasonStats([], 2)).toEqual({
      predictions: 2,
      perfectPodiums: 0,
      winners: 0,
      successRate: 0,
      bestStreak: 0,
      curve: [],
      bestShot: null,
    });
  });

  const arbitraryLines = fc
    .array(fc.tuple(fc.integer({ min: 1, max: 28 }), fc.integer({ min: 0, max: 28 })), {
      maxLength: 30,
    })
    .map((rows) => rows.map(([day, points], i) => line(`e${i}`, day, points)));

  it("ends the curve on the total and keeps success between 0 and 100", () => {
    fc.assert(
      fc.property(arbitraryLines, (rows) => {
        const stats = seasonStats(rows, rows.length);
        const total = rows.reduce((sum, r) => sum + r.points, 0);
        expect(stats.curve.at(-1)?.total ?? 0).toBe(total);
        expect(stats.successRate).toBeGreaterThanOrEqual(0);
        expect(stats.successRate).toBeLessThanOrEqual(100);
        expect(stats.bestStreak).toBeLessThanOrEqual(rows.length);
      }),
    );
  });

  it("does not depend on the order the lines arrive in", () => {
    fc.assert(
      fc.property(arbitraryLines, (rows) => {
        expect(seasonStats([...rows].reverse(), 3)).toEqual(seasonStats(rows, 3));
      }),
    );
  });
});

describe("average curve of the players", () => {
  it("averages the running total of every player on the same events", () => {
    // given three players, a missing line counting for 0
    const all = [
      { eventId: "a", points: 12 },
      { eventId: "a", points: 0 },
      { eventId: "b", points: 6 },
      { eventId: "z", points: 99 },
    ];
    // then only my events count, in my order
    expect(averageCurve(["a", "b"], all, 3)).toEqual([4, 6]);
  });

  it("is empty without players", () => {
    expect(averageCurve(["a"], [], 0)).toEqual([0]);
  });
});
