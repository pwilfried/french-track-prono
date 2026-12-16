import { describe, expect, it } from "vitest";

import { PREDICTION_JOKERS } from "@/domain/league-jokers";

import { jokerArt } from "./league-joker-grid";

describe("jokerArt", () => {
  it("draws every league joker, none is left without a drawing", () => {
    for (const joker of PREDICTION_JOKERS) expect(jokerArt(joker)).not.toBeNull();
  });

  it("gives each league joker its own drawing", () => {
    const arts = PREDICTION_JOKERS.map((joker) => jokerArt(joker));
    expect(new Set(arts).size).toBe(PREDICTION_JOKERS.length);
  });
});
