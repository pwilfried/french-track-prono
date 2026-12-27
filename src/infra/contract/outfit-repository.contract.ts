import { describe, expect, it } from "vitest";

import type { OutfitRepository } from "@/application/save-outfit";
import { ANIMALS } from "@/domain/band";
import { BIB_COLORS } from "@/domain/bib";
import { ACCESSORIES, SINGLET_PATTERNS, type Outfit } from "@/domain/outfit";

export type OutfitPlayer = { userId: string; outfits: OutfitRepository };

/**
 * Contract of the OutfitRepository port, run against the in-memory fake AND the real Supabase
 * adapter. `winner`: a player with a point in the throws and a league won; else nothing won.
 */
export function outfitRepositoryContract(
  name: string,
  newPlayer: (options: { winner: boolean }) => Promise<OutfitPlayer>,
) {
  const outfit: Outfit = {
    animal: "lievre",
    pattern: "band",
    color: "blue",
    patternColor: "gold",
    number: 42,
    accessory: "glasses",
  };

  describe(`OutfitRepository contract: ${name}`, () => {
    it("gives a new player the hare, without accessory, and nothing else won", async () => {
      const { userId, outfits } = await newPlayer({ winner: false });

      expect(await outfits.find(userId)).toMatchObject({ animal: "lievre", accessory: "none" });
      expect(await outfits.myUnlocks()).toEqual({ animals: ["lievre"], laurel: false });
    });

    it("finds nothing for an unknown player", async () => {
      const { outfits } = await newPlayer({ winner: false });

      expect(await outfits.find(crypto.randomUUID())).toBeNull();
    });

    it("saves every pattern, colour and accessory of the game", async () => {
      const { userId, outfits } = await newPlayer({ winner: true });
      const choices: Outfit[] = [
        ...SINGLET_PATTERNS.map((pattern) => ({ ...outfit, pattern })),
        ...BIB_COLORS.map((color, i) => ({
          ...outfit,
          color,
          patternColor: BIB_COLORS[(i + 1) % BIB_COLORS.length]!,
        })),
        ...ACCESSORIES.map((accessory) => ({ ...outfit, accessory })),
      ];

      for (const choice of choices) {
        expect(await outfits.save(userId, choice)).toBe("saved");
        expect(await outfits.find(userId)).toEqual(choice);
      }
    });

    it("lets a player wear the animal and the laurel they won", async () => {
      const { userId, outfits } = await newPlayer({ winner: true });
      const won: Outfit = { ...outfit, animal: "ours", accessory: "laurel" };

      expect(await outfits.myUnlocks()).toEqual({ animals: ["lievre", "ours"], laurel: true });
      expect(await outfits.save(userId, won)).toBe("saved");
      expect(await outfits.find(userId)).toEqual(won);
    });

    it("refuses each animal and the laurel before they are won, and saves nothing", async () => {
      const { userId, outfits } = await newPlayer({ winner: false });
      await outfits.save(userId, outfit);

      for (const animal of ANIMALS.filter((a) => a !== "lievre")) {
        expect(await outfits.save(userId, { ...outfit, number: 1, animal })).toBe("locked");
      }
      expect(await outfits.save(userId, { ...outfit, accessory: "laurel" })).toBe("locked");
      expect(await outfits.find(userId)).toEqual(outfit);
    });
  });
}
