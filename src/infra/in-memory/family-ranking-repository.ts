import type { FamilyRankingRepository } from "@/application/family-ranking";
import { ANIMALS, type Animal } from "@/domain/band";

export type InMemoryFamilyRankingRepository = FamilyRankingRepository & {
  /** A player's families of the band and whether they agreed to appear in their rankings. */
  set(userId: string, animals: readonly Animal[], agreed: boolean): void;
};

/** Test double of the FamilyRankingRepository port (#1342). Same rules as the database. */
export function createInMemoryFamilyRankingRepository(): InMemoryFamilyRankingRepository {
  const players = new Map<string, { animals: Set<Animal>; agreed: boolean }>();
  const members = (animal: Animal) =>
    [...players].filter(([, p]) => p.agreed && p.animals.has(animal)).map(([id]) => id);
  return {
    set(userId, animals, agreed) {
      players.set(userId, { animals: new Set(animals), agreed });
    },
    async members(animal) {
      return members(animal);
    },
    async counts() {
      const counts: Partial<Record<Animal, number>> = {};
      for (const animal of ANIMALS) {
        const n = members(animal).length;
        if (n > 0) counts[animal] = n;
      }
      return counts;
    },
  };
}
