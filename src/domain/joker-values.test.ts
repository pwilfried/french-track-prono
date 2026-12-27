import { describe, expect, it } from "vitest";

import {
  DEFAULT_JOKER_VALUES,
  JOKER_SETTINGS,
  VALUED_JOKERS,
  isJokerValue,
  jokerValuesOf,
  stepJokerValue,
  valuedJokerOf,
} from "./joker-values";

describe("joker values", () => {
  it("reads the values from the scale, the defaults for a missing one", () => {
    expect(jokerValuesOf({ exact_slot: 3, joker_double: 2.5, joker_mirror: 0 })).toEqual({
      ...DEFAULT_JOKER_VALUES,
      double: 2.5,
      mirror: 0,
    });
    expect(jokerValuesOf({})).toEqual(DEFAULT_JOKER_VALUES);
  });

  it("keeps every default within its bounds", () => {
    for (const joker of VALUED_JOKERS) {
      expect(isJokerValue(joker, JOKER_SETTINGS[joker].initial)).toBe(true);
    }
  });

  it("refuses a value out of the bounds, or between two steps", () => {
    expect(isJokerValue("double", 1.5)).toBe(true);
    expect(isJokerValue("double", 3)).toBe(true);
    for (const value of [1, 3.5, 2.25, NaN, Infinity]) {
      expect(isJokerValue("double", value)).toBe(false);
    }
    expect(isJokerValue("sabotage", 55)).toBe(true);
    expect(isJokerValue("sabotage", 52)).toBe(false);
    expect(isJokerValue("mirror", 0)).toBe(true);
    expect(isJokerValue("captain", 3.5)).toBe(false);
    expect(isJokerValue("personal_best", 1)).toBe(false);
    expect(isJokerValue("false_start", 80)).toBe(false);
    expect(isJokerValue("home_advantage", 0)).toBe(false);
    expect(isJokerValue("home_advantage", 15)).toBe(true);
  });

  it("steps up and down, and stops at the bounds", () => {
    expect(stepJokerValue("double", 2, 1)).toBe(2.5);
    expect(stepJokerValue("double", 3, 1)).toBe(3);
    expect(stepJokerValue("double", 1.5, -1)).toBe(1.5);
    expect(stepJokerValue("sabotage", 50, -1)).toBe(45);
  });

  it("names the joker of a rule of the scale, none for the other rules", () => {
    expect(valuedJokerOf("joker_chrono")).toBe("chrono");
    expect(valuedJokerOf("joker_captain")).toBe("captain");
    expect(valuedJokerOf("joker_scout")).toBeNull();
    expect(valuedJokerOf("joker_spy")).toBeNull();
    expect(valuedJokerOf("exact_slot")).toBeNull();
  });
});
