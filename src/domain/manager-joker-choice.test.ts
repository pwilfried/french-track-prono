import { describe, expect, it } from "vitest";

import { JOKER_HAND_SIZE } from "./league-joker-choice";
import { MANAGER_JOKERS } from "./manager-jokers";
import {
  PROPOSED_MANAGER_JOKERS,
  PUBLIC_MANAGER_JOKERS,
  managerPublicHand,
  validateManagerJokerChoice,
} from "./manager-joker-choice";

describe("the jokers chosen for a Manager league", () => {
  it("proposes five cards to a private league", () => {
    expect(PROPOSED_MANAGER_JOKERS).toEqual([
      "captain",
      "extended_bench",
      "coaching",
      "home_advantage",
      "express_transfer",
    ]);
    expect(PROPOSED_MANAGER_JOKERS).toHaveLength(JOKER_HAND_SIZE);
  });

  it("gives a public league four fixed, simple jokers", () => {
    expect(PUBLIC_MANAGER_JOKERS).toEqual([
      "home_advantage",
      "personal_best",
      "false_start",
      "scout",
    ]);
  });

  it("keeps the cards of the public set the admin left on, never a replacement", () => {
    expect(managerPublicHand(MANAGER_JOKERS.filter((j) => j !== "scout"))).toEqual([
      "home_advantage",
      "personal_best",
      "false_start",
    ]);
  });

  it("accepts five distinct active jokers, in the order of the catalogue", () => {
    expect(
      validateManagerJokerChoice(
        ["scout", "captain", "coaching", "false_start", "personal_best"],
        MANAGER_JOKERS,
      ),
    ).toEqual({
      ok: true,
      jokers: ["captain", "false_start", "coaching", "personal_best", "scout"],
    });
  });

  it.each([
    ["four cards", ["captain", "coaching", "scout", "false_start"]],
    [
      "six cards",
      ["captain", "coaching", "scout", "false_start", "personal_best", "home_advantage"],
    ],
    ["a card twice", ["captain", "captain", "scout", "false_start", "coaching"]],
    ["a joker of the predictions", ["captain", "double", "scout", "false_start", "coaching"]],
  ])("refuses %s", (_, jokers) => {
    expect(validateManagerJokerChoice(jokers, MANAGER_JOKERS)).toEqual({
      ok: false,
      code: "LEAGUE_JOKERS_INVALID",
    });
  });

  it("accepts all the cards left when the admin left fewer than five on (#2549)", () => {
    expect(validateManagerJokerChoice(["scout", "captain"], ["captain", "scout"])).toEqual({
      ok: true,
      jokers: ["captain", "scout"],
    });
    expect(validateManagerJokerChoice(["scout"], ["captain", "scout"]).ok).toBe(false);
  });

  it("refuses a joker the admin turned off", () => {
    expect(
      validateManagerJokerChoice(
        ["captain", "coaching", "scout", "false_start", "personal_best"],
        MANAGER_JOKERS.filter((j) => j !== "scout"),
      ),
    ).toEqual({ ok: false, code: "LEAGUE_JOKERS_INVALID" });
  });
});
