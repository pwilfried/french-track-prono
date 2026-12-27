import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT, canWear, type Outfit } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import { saveOutfit, type OutfitRepository } from "./save-outfit";

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeOutfits(): OutfitRepository {
  let mine: Outfit = DEFAULT_OUTFIT;
  const unlocks = { animals: ["lievre" as const, "ours" as const], laurel: false };
  return {
    find: async () => mine,
    myUnlocks: async () => unlocks,
    async save(_, outfit) {
      if (!canWear(outfit, unlocks)) return "locked";
      mine = outfit;
      return "saved";
    },
  };
}

const typed = {
  animal: "ours",
  pattern: "diag",
  color: "red",
  patternColor: "white",
  number: "7",
  accessory: "headband",
};

describe("a player changes their outfit", () => {
  it("saves an outfit made of what they won", async () => {
    // given a player who scored in the throws, when they dress the bear
    const outfits = fakeOutfits();
    await saveOutfit({ outfits }).execute({ userId: "u1", outfit: typed });
    // then they wear it
    expect(await outfits.find("u1")).toEqual({ ...typed, number: 7 });
  });

  it.each([
    [{ animal: "chat" }, "OUTFIT_LOCKED"],
    [{ accessory: "laurel" }, "OUTFIT_LOCKED"],
    [{ patternColor: "red" }, "OUTFIT_COLORS_SAME"],
    [{ accessory: "crown" }, "OUTFIT_INVALID"],
  ])("refuses %j with %s, and keeps the former outfit", async (change, code) => {
    const outfits = fakeOutfits();
    await expect(
      saveOutfit({ outfits }).execute({ userId: "u1", outfit: { ...typed, ...change } }),
    ).rejects.toEqual(new UseCaseError(code as never));
    expect(await outfits.find("u1")).toEqual(DEFAULT_OUTFIT);
  });
});
