import { describe, expect, it } from "vitest";

import type { Discipline } from "./discipline";
import {
  OTHER_ODDS_GAP,
  podiumChances,
  SUGGESTED_ODDS_MAX,
  SUGGESTED_ODDS_MIN,
  suggestOdds,
  type OddsEntrant,
} from "./odds-suggestion";

const sprint: Discipline = {
  name: "100 m",
  family: "sprint",
  unit: "time",
  lowerIsBetter: true,
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};
const longJump: Discipline = {
  name: "Saut en longueur",
  family: "horizontal_jumps",
  unit: "distance",
  lowerIsBetter: false,
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};

const entrant = (athleteId: string, sb: string | null, pr: string | null = null): OddsEntrant => ({
  athleteId,
  sb,
  pr,
});

/** A sprint final of four, and one far behind them. */
const FIELD = [
  entrant("a", "9.80"),
  entrant("b", "9.90"),
  entrant("c", "10.00"),
  entrant("d", "10.10"),
];
const OUTSIDER = entrant("z", "11.50");

describe("suggestOdds", () => {
  it("shares three podium places between the entrants", () => {
    const fields = [
      [1246, 1244, 1241, 1241, 1241, 1241, 1237, 1236, 1236, 1211],
      [1319, 1229, 1180, 1170, 1170, 1170, 1140, 1131, 1101, 1000],
      [1200, 1200, 1200, 1200],
    ];
    for (const points of fields) {
      const total = podiumChances(points).reduce((sum, c) => sum + c, 0);
      expect(total).toBeCloseTo(3, 6);
    }
  });

  it("keeps everyone well above 1.3 in a tight final", () => {
    const marks = ["9.90", "9.91", "9.91", "9.92", "9.92", "9.93", "9.93", "9.94"];
    const { odds } = suggestOdds(
      marks.map((m, i) => entrant(String(i), m)),
      sprint,
      "M",
    );
    // Eight equal athletes have 3 chances in 8 each: 1.3 / 0.375 = 3.5.
    for (const p of odds!.proposed) {
      expect(p.odds).toBeGreaterThanOrEqual(2.5);
      expect(p.odds).toBeLessThanOrEqual(5);
    }
  });

  it("keeps the next two athletes well under 8 behind a dominant favourite", () => {
    const marks = ["9.60", "9.98", "9.99", "10.10", "10.12", "10.15", "10.20", "10.25"];
    const { odds } = suggestOdds(
      marks.map((m, i) => entrant(String(i), m)),
      sprint,
      "M",
    );
    const values = odds!.proposed.map((p) => p.odds);
    expect(values[0]).toBe(SUGGESTED_ODDS_MIN);
    expect(values[1]).toBeLessThan(3);
    expect(values[2]).toBeLessThan(3);
    expect(values[7]).toBe(SUGGESTED_ODDS_MAX);
  });

  it("puts everyone at 1.3 when three athletes or fewer have a mark", () => {
    const { odds } = suggestOdds(
      [entrant("a", "9.80"), entrant("b", "10.00"), entrant("c", "11.50")],
      sprint,
      "M",
    );
    expect(odds!.proposed.map((p) => p.odds)).toEqual([1.3, 1.3, 1.3]);
    expect(odds!.other).toBe(3.3);
    expect(SUGGESTED_ODDS_MIN).toBe(1.3);
  });

  it("raises the odds with the gap to the rivals, rounded to the tenth", () => {
    const { odds } = suggestOdds(FIELD, sprint, "M");
    const values = odds!.proposed.map((p) => p.odds);
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["a", "b", "c", "d"]);
    expect(values[1]).toBeLessThan(values[2]);
    expect(values[2]).toBeLessThan(values[3]);
    for (const value of values) expect(Math.round(value * 10) / 10).toBe(value);
  });

  it("caps the biggest outsider at 8, and sets another athlete 2 above", () => {
    const { odds } = suggestOdds([...FIELD, OUTSIDER], sprint, "M");
    expect(odds!.proposed.at(-1)).toEqual({ athleteId: "z", odds: SUGGESTED_ODDS_MAX });
    expect(SUGGESTED_ODDS_MAX).toBe(8);
    expect(odds!.other).toBe(SUGGESTED_ODDS_MAX + OTHER_ODDS_GAP);
    expect(OTHER_ODDS_GAP).toBe(2);
  });

  it("leaves an athlete without a mark out and names them", () => {
    const { odds, withoutMark } = suggestOdds(
      [entrant("a", "9.80"), entrant("n", null), entrant("x", "fell")],
      sprint,
      "M",
    );
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["a"]);
    expect(withoutMark).toEqual(["n", "x"]);
  });

  it("suggests nothing when no one has a mark", () => {
    expect(suggestOdds([entrant("n", null)], sprint, "M")).toEqual({
      odds: null,
      withoutMark: ["n"],
    });
  });

  it("puts the longest jump first", () => {
    const { odds } = suggestOdds([entrant("a", "8.10"), entrant("b", "8.30")], longJump, "M");
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["b", "a"]);
  });

  it("gives tied marks the same odds, in start-list order", () => {
    const { odds } = suggestOdds(
      [entrant("b", "9.90"), entrant("a", "9.90"), entrant("c", "10.10"), entrant("d", "10.10")],
      sprint,
      "M",
    );
    const [b, a, c, d] = odds!.proposed;
    expect([b, a, c, d].map((p) => p.athleteId)).toEqual(["b", "a", "c", "d"]);
    expect(a.odds).toBe(b.odds);
    expect(d.odds).toBe(c.odds);
  });

  it("falls back on the personal best, degraded by 2 %, without a season best", () => {
    // 9.80 × 1.02 = 9.996: behind a 9.99 season best, ahead of a 10.00 one.
    const { odds } = suggestOdds(
      [entrant("slower", "10.00"), entrant("pb", null, "9.80"), entrant("faster", "9.99")],
      sprint,
      "M",
    );
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["faster", "pb", "slower"]);
  });

  it("suggests nothing without a scoring table (mixed relay, unknown discipline)", () => {
    expect(suggestOdds([entrant("a", "9.80")], sprint, "X").odds).toBeNull();
    expect(
      suggestOdds([entrant("a", "9.80")], { ...sprint, name: "Course en sac" }, "M").odds,
    ).toBeNull();
  });

  it("always stays between the bounds", () => {
    const marks = ["9.58", "9.80", "10.00", "10.40", "11.00", "12.50", "15.00"];
    const { odds } = suggestOdds(
      marks.map((m, i) => entrant(String(i), m)),
      sprint,
      "M",
    );
    for (const p of odds!.proposed) {
      expect(p.odds).toBeGreaterThanOrEqual(SUGGESTED_ODDS_MIN);
      expect(p.odds).toBeLessThanOrEqual(SUGGESTED_ODDS_MAX);
    }
  });
});
