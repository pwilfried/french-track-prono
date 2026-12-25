import { describe, expect, it } from "vitest";

import { disciplineRulesOf, firstChronoMargin, isValidGap } from "./discipline-rules";

describe("isValidGap", () => {
  it("takes whole hundredths, from 0.01 up to the largest gap of the unit", () => {
    expect(isValidGap(0.29, "time")).toBe(true);
    expect(isValidGap(0.01, "distance")).toBe(true);
    expect(isValidGap(300, "time")).toBe(true);
    expect(isValidGap(5, "distance")).toBe(true);
    expect(isValidGap(500, "points")).toBe(true);
  });

  it("refuses zero, a negative or absurd gap, a thousandth and what is not a number", () => {
    expect(isValidGap(0, "time")).toBe(false);
    expect(isValidGap(-1, "time")).toBe(false);
    expect(isValidGap(300.01, "time")).toBe(false);
    expect(isValidGap(6, "distance")).toBe(false);
    expect(isValidGap(501, "points")).toBe(false);
    // Marks are compared to the hundredth: 0.004 would only take the exact mark.
    expect(isValidGap(0.004, "time")).toBe(false);
    expect(isValidGap(0.055, "distance")).toBe(false);
    expect(isValidGap(Number.NaN, "time")).toBe(false);
    expect(isValidGap(Infinity, "time")).toBe(false);
  });
});

describe("disciplineRulesOf", () => {
  const scale = {
    exact_slot: 3,
    "tolerance:100 m": 0.05,
    "chrono_margin:100 m": 0.1,
    "tolerance:200 m": 0.08,
    "chrono_margin:200 m": 0.2,
  };

  it("reads the tolerance and the margin of one discipline in the scale of a competition", () => {
    expect(disciplineRulesOf(scale, "200 m")).toEqual({ tolerance: 0.08, chronoMargin: 0.2 });
  });

  it("has none for a discipline the scale does not know", () => {
    expect(disciplineRulesOf(scale, "Javelot")).toBeNull();
    expect(disciplineRulesOf({ "tolerance:Javelot": 0.5 }, "Javelot")).toBeNull();
  });
});

describe("firstChronoMargin", () => {
  it("J16 starts a new discipline with the margin of its family", () => {
    expect(firstChronoMargin("sprint")).toBe(0.1);
    expect(firstChronoMargin("hurdles")).toBe(0.1);
    expect(firstChronoMargin("relay")).toBe(0.1);
    expect(firstChronoMargin("middle")).toBe(1);
    expect(firstChronoMargin("long")).toBe(3);
    expect(firstChronoMargin("horizontal_jumps")).toBe(0.05);
    expect(firstChronoMargin("vertical_jumps")).toBe(0.05);
    expect(firstChronoMargin("throws")).toBe(0.3);
    expect(firstChronoMargin("combined")).toBe(50);
  });
});
