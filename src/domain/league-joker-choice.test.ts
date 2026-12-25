import { describe, expect, it } from "vitest";

import {
  JOKER_HAND_SIZE,
  JOKER_SETS,
  isNewJoker,
  PUBLIC_LEAGUE_JOKERS,
  jokerSetOf,
  excessCards,
  missingAtFirst,
  missingCards,
  toggleJoker,
  validateJokerChoice,
} from "./league-joker-choice";
import { PREDICTION_JOKERS } from "./league-jokers";

const ALL = PREDICTION_JOKERS;

describe("the jokers chosen for a league", () => {
  it("offers Classique and Chaos, five cards each", () => {
    expect(JOKER_SETS.classic).toEqual([
      "double",
      "all_or_nothing",
      "safety_net",
      "spy",
      "outsider",
    ]);
    expect(JOKER_SETS.chaos).toEqual(["sabotage", "mirror", "double", "all_or_nothing", "chrono"]);
    expect(JOKER_SETS.classic).toHaveLength(JOKER_HAND_SIZE);
    expect(JOKER_SETS.chaos).toHaveLength(JOKER_HAND_SIZE);
  });

  it("gives a public league four fixed jokers, never a sabotage", () => {
    expect(PUBLIC_LEAGUE_JOKERS).toEqual(["safety_net", "spy", "outsider", "cocorico"]);
    expect(PUBLIC_LEAGUE_JOKERS).not.toContain("sabotage");
  });

  it("names the set a hand matches, whatever the order", () => {
    expect(jokerSetOf(["outsider", "spy", "safety_net", "all_or_nothing", "double"])).toBe(
      "classic",
    );
    expect(jokerSetOf([...JOKER_SETS.chaos].reverse())).toBe("chaos");
    expect(jokerSetOf(["double", "all_or_nothing", "safety_net", "spy", "chrono"])).toBeNull();
    expect(jokerSetOf(ALL)).toBeNull();
  });

  it("accepts five distinct active jokers, in the order of the catalogue", () => {
    expect(validateJokerChoice(["spy", "double", "chrono", "mirror", "outsider"], ALL)).toEqual({
      ok: true,
      jokers: ["double", "spy", "outsider", "mirror", "chrono"],
    });
  });

  it.each([
    ["four cards", ["double", "spy", "chrono", "mirror"]],
    ["six cards", ["double", "spy", "chrono", "mirror", "outsider", "cocorico"]],
    ["a card twice", ["double", "double", "chrono", "mirror", "outsider"]],
    ["an unknown card", ["double", "boost", "chrono", "mirror", "outsider"]],
  ])("refuses %s", (_, jokers) => {
    expect(validateJokerChoice(jokers, ALL)).toEqual({ ok: false, code: "LEAGUE_JOKERS_INVALID" });
  });

  it("refuses a joker the admin turned off", () => {
    const active = ALL.filter((j) => j !== "chrono");
    expect(validateJokerChoice(JOKER_SETS.chaos, active)).toEqual({
      ok: false,
      code: "LEAGUE_JOKERS_INVALID",
    });
  });

  it("adds a card, takes one back, and refuses a sixth", () => {
    expect(toggleJoker(["double"], "spy")).toEqual({ jokers: ["double", "spy"], refused: false });
    expect(toggleJoker(["double", "spy"], "double")).toEqual({ jokers: ["spy"], refused: false });
    expect(toggleJoker(JOKER_SETS.classic, "chrono")).toEqual({
      jokers: JOKER_SETS.classic,
      refused: true,
    });
  });

  it("counts the cards still missing", () => {
    expect(missingCards(["double", "spy", "chrono"])).toBe(2);
    expect(missingCards(JOKER_SETS.classic)).toBe(0);
  });

  it("counts a card of the proposed set turned off as missing, never replaced (#2378)", () => {
    const withoutDouble = ALL.filter((joker) => joker !== "double");

    expect(missingAtFirst(JOKER_SETS.classic, withoutDouble)).toBe(1);
    expect(missingAtFirst(JOKER_SETS.classic, ALL)).toBe(0);
  });
});

describe("isNewJoker", () => {
  const now = new Date("2026-12-24T12:00:00Z");

  it("marks a joker turned on less than 30 days ago as new", () => {
    expect(isNewJoker("2026-12-20T08:00:00Z", now)).toBe(true);
  });

  it("no longer marks it after 30 days", () => {
    expect(isNewJoker("2026-11-24T11:59:00Z", now)).toBe(false);
  });

  it("never marks a joker on since the start", () => {
    expect(isNewJoker(null, now)).toBe(false);
  });

  it("counts the cards to take back when a league made before v0.65 keeps its nine", () => {
    expect(excessCards(ALL)).toBe(ALL.length - JOKER_HAND_SIZE);
    expect(missingCards(ALL)).toBe(0);
    expect(excessCards(JOKER_SETS.classic)).toBe(0);
    expect(excessCards(["double"])).toBe(0);
    expect(validateJokerChoice(ALL, ALL)).toEqual({ ok: false, code: "LEAGUE_JOKERS_INVALID" });
  });
});
