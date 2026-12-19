import { ANIMALS, type Animal } from "@/domain/band";

/**
 * Port: who appears in the ranking of each family of the band (#1342). Only the players who agreed
 * are given, by their id; never their disciplines nor their sex. Real adapter = Supabase, fake =
 * in memory.
 */
export interface FamilyRankingRepository {
  /** The ids of the players of the family who agreed to appear in its ranking. */
  members(animal: Animal): Promise<string[]>;
  /** How many players agreed in each family; a family nobody agreed in may be absent. */
  counts(): Promise<Partial<Record<Animal, number>>>;
}

/** How many players agreed in each family of the band (#1342), 0 when none did. */
export function countFamilyPlayers(ports: { families: FamilyRankingRepository }) {
  return {
    async execute(): Promise<Record<Animal, number>> {
      const counts = await ports.families.counts();
      return Object.fromEntries(ANIMALS.map((a) => [a, counts[a] ?? 0])) as Record<Animal, number>;
    },
  };
}
