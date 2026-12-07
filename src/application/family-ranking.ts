import { ANIMALS, type Animal } from "@/domain/band";
import { familyRankingShown } from "@/domain/family-ranking";

import { getGeneralRanking, type RankingRepository, type RankingRow } from "./rankings";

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

/** The ranking of a family: how many players agreed, and their ranking once they are enough. */
export type FamilyRanking = {
  animal: Animal;
  players: number;
  /** Null while fewer players than the minimum agreed. */
  rows: RankingRow[] | null;
};

/**
 * The ranking of a family of the band (#1342): the players who agreed, on the points of the
 * competitions given (the season, as « Général »), with their moves. No ranking, and no points
 * read, while fewer players than the minimum agreed.
 */
export function getFamilyRanking(ports: {
  ranking: RankingRepository;
  families: FamilyRankingRepository;
}) {
  return {
    async execute(input: {
      animal: Animal;
      competitionSlugs: string[];
      previousSlugs?: string[] | null;
    }): Promise<FamilyRanking> {
      const members = new Set(await ports.families.members(input.animal));
      if (!familyRankingShown(members.size)) {
        return { animal: input.animal, players: members.size, rows: null };
      }
      // The same ranking as « Général », on the lines of the family's players only.
      const ofFamily: RankingRepository = {
        competitionLines: async (slug) =>
          (await ports.ranking.competitionLines(slug)).filter((l) => members.has(l.userId)),
      };
      const rows = await getGeneralRanking({ ranking: ofFamily }).execute(input);
      return { animal: input.animal, players: members.size, rows };
    },
  };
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
