import type { RankingLine, RankingRepository } from "@/application/rankings";

/** Test double of the RankingRepository port: score lines given by competition slug. */
export function createInMemoryRankingRepository(
  linesByCompetition: Record<string, RankingLine[]>,
): RankingRepository {
  return {
    async competitionLines(competitionSlug, userIds) {
      const kept = userIds && new Set(userIds);
      return (linesByCompetition[competitionSlug] ?? [])
        .filter((line) => !kept || kept.has(line.userId))
        .map((line) => ({ ...line }));
    },
  };
}
