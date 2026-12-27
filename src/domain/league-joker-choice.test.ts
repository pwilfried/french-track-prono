import { describe, expect, it } from "vitest";

import {
  JOKER_HAND_SIZE,
  JOKER_SETS,
  isNewJoker,
  PUBLIC_LEAGUE_JOKERS,
  jokerSetOf,
  checkJokerCards,
  excessCards,
  handAtFirst,
  jokerHandSize,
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
    expect(missingCards(["double", "spy", "chrono"], ALL)).toBe(2);
    expect(missingCards(JOKER_SETS.classic, ALL)).toBe(0);
  });

  it("never replaces a card of the proposed set turned off, while there is a choice (#2378)", () => {
    const withoutDouble = ALL.filter((joker) => joker !== "double");

    expect(handAtFirst(JOKER_SETS.classic, withoutDouble)).toEqual([
      "all_or_nothing",
      "safety_net",
      "spy",
      "outsider",
    ]);
    expect(handAtFirst(JOKER_SETS.classic, ALL)).toEqual(JOKER_SETS.classic);
    expect(missingAtFirst(JOKER_SETS.classic, withoutDouble)).toBe(1);
    expect(missingAtFirst(JOKER_SETS.classic, ALL)).toBe(0);
  });

  describe("when the admin left few jokers on (#2549)", () => {
    const three = ["sabotage", "mirror", "chrono"] as const;

    it("asks for 5 cards, or all the ones left when there are fewer", () => {
      expect(jokerHandSize(ALL)).toBe(5);
      expect(jokerHandSize(JOKER_SETS.chaos)).toBe(5);
      expect(jokerHandSize(three)).toBe(3);
      expect(jokerHandSize([])).toBe(0);
    });

    it("accepts all the cards left, and no part of them", () => {
      expect(validateJokerChoice(["chrono", "sabotage", "mirror"], three)).toEqual({
        ok: true,
        jokers: ["sabotage", "mirror", "chrono"],
      });
      expect(validateJokerChoice(["chrono", "sabotage"], three).ok).toBe(false);
      expect(validateJokerChoice(["chrono", "chrono", "sabotage"], three).ok).toBe(false);
      expect(validateJokerChoice([], [])).toEqual({ ok: true, jokers: [] });
    });

    it("counts the cards missing against the ones left", () => {
      expect(missingCards(["chrono"], three)).toBe(2);
      expect(missingCards(three, three)).toBe(0);
      expect(missingCards([], [])).toBe(0);
    });

    it("chooses them all at first: no other hand is possible", () => {
      expect(handAtFirst(JOKER_SETS.classic, three)).toEqual(three);
      expect(handAtFirst(JOKER_SETS.classic, JOKER_SETS.chaos)).toEqual(JOKER_SETS.chaos);
    });
  });

  it("checks the cards sent without knowing which are on: known, distinct, five at most", () => {
    expect(checkJokerCards(["spy", "double"], ALL)).toEqual({
      ok: true,
      jokers: ["double", "spy"],
    });
    expect(checkJokerCards([], ALL)).toEqual({ ok: true, jokers: [] });
    for (const refused of [["spy", "spy"], ["spy", "captain"], ALL.slice(0, 6)]) {
      expect(checkJokerCards(refused, ALL)).toEqual({ ok: false, code: "LEAGUE_JOKERS_INVALID" });
    }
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
    expect(missingCards(ALL, ALL)).toBe(0);
    expect(excessCards(JOKER_SETS.classic)).toBe(0);
    expect(excessCards(["double"])).toBe(0);
    expect(validateJokerChoice(ALL, ALL)).toEqual({ ok: false, code: "LEAGUE_JOKERS_INVALID" });
  });
});
