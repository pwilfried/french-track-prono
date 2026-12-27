import { describe, expect, it } from "vitest";

import type { Discipline } from "./discipline";
import {
  OTHER_ODDS_GAP,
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

describe("suggestOdds", () => {
  it("gives the favourite the lowest odds, 1.3", () => {
    const { odds } = suggestOdds([entrant("b", "10.00"), entrant("a", "9.80")], sprint, "M");
    expect(odds!.proposed[0]).toEqual({ athleteId: "a", odds: SUGGESTED_ODDS_MIN });
    expect(SUGGESTED_ODDS_MIN).toBe(1.3);
  });

  it("raises the odds with the gap to the favourite, rounded to the tenth", () => {
    const { odds } = suggestOdds(
      [entrant("a", "9.80"), entrant("b", "9.90"), entrant("c", "10.00")],
      sprint,
      "M",
    );
    const [a, b, c] = odds!.proposed.map((p) => p.odds);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    for (const value of [a, b, c]) expect(Math.round(value * 10) / 10).toBe(value);
  });

  it("caps the biggest outsider at 8", () => {
    const { odds } = suggestOdds([entrant("a", "9.80"), entrant("z", "11.50")], sprint, "M");
    expect(odds!.proposed[1]).toEqual({ athleteId: "z", odds: SUGGESTED_ODDS_MAX });
    expect(SUGGESTED_ODDS_MAX).toBe(8);
  });

  it("sets another athlete at the biggest proposed odds plus 2", () => {
    const { odds } = suggestOdds([entrant("a", "9.80"), entrant("z", "11.50")], sprint, "M");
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

  it("prices a two-athlete event: the favourite at 1.3, the other one higher", () => {
    const { odds } = suggestOdds([entrant("a", "8.10"), entrant("b", "8.30")], longJump, "M");
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["b", "a"]);
    expect(odds!.proposed[0].odds).toBe(1.3);
    expect(odds!.proposed[1].odds).toBeGreaterThan(1.3);
    expect(odds!.other).toBe(Math.round((odds!.proposed[1].odds + 2) * 10) / 10);
  });

  it("gives tied marks the same odds, in start-list order", () => {
    const { odds } = suggestOdds(
      [entrant("b", "9.90"), entrant("a", "9.90"), entrant("c", "10.10")],
      sprint,
      "M",
    );
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["b", "a", "c"]);
    expect(odds!.proposed[0].odds).toBe(1.3);
    expect(odds!.proposed[1].odds).toBe(1.3);
  });

  it("falls back on the personal best, degraded, without a season best", () => {
    // 9.80 × 1.05 = 10.29: well behind a 9.90 season best.
    const { odds } = suggestOdds([entrant("pb", null, "9.80"), entrant("sb", "9.90")], sprint, "M");
    expect(odds!.proposed[0].athleteId).toBe("sb");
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
