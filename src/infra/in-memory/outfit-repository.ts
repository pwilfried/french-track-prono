import type { OutfitRepository } from "@/application/save-outfit";
import { ANIMALS } from "@/domain/band";
import { canWear, DEFAULT_OUTFIT, type Outfit, type OutfitUnlocks } from "@/domain/outfit";

/**
 * Test double of the OutfitRepository port, for the signed-in player `userId`. Same rules as the
 * database, except that every outfit starts as the default one (the database draws it).
 */
export function createInMemoryOutfitRepository(
  userId: string,
  unlocks: OutfitUnlocks = { animals: ["lievre"], laurel: false },
): OutfitRepository {
  let mine: Outfit = DEFAULT_OUTFIT;
  return {
    async find(id) {
      return id === userId ? mine : null;
    },
    async myUnlocks() {
      return {
        animals: ANIMALS.filter((a) => unlocks.animals.includes(a)),
        laurel: unlocks.laurel,
      };
    },
    async save(id, outfit) {
      if (id !== userId) return "saved";
      // What is already worn stays, won or not.
      const worn: OutfitUnlocks = {
        animals: [...unlocks.animals, mine.animal],
        laurel: unlocks.laurel || mine.accessory === "laurel",
      };
      if (!canWear(outfit, worn)) return "locked";
      mine = outfit;
      return "saved";
    },
  };
}
