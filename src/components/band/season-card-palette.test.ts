import { describe, expect, it } from "vitest";

import { ANIMALS } from "@/domain/band";
import { contrastRatio } from "@/lib/contrast";

import { SEASON_CARD_PALETTE } from "./season-card-palette";

describe("SEASON_CARD_PALETTE", () => {
  it.each(ANIMALS)("gives the %s card a text that passes AA on its background", (animal) => {
    const { background, text } = SEASON_CARD_PALETTE[animal];
    expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it("writes in FrenchTrack blue on the light cards and in cream on the bear's dark one", () => {
    for (const animal of ANIMALS) {
      expect(SEASON_CARD_PALETTE[animal].text).toBe(animal === "ours" ? "#F3E3C7" : "#084595");
    }
  });
});
