import { tonightOf, type EveningRankingRepository, type RankingLine } from "@/application/rankings";

/** Test double of the EveningRankingRepository port (#1953): the score lines given by competition slug. */
export function createInMemoryEveningRankingRepository(
  linesByCompetition: Record<string, RankingLine[]>,
): EveningRankingRepository {
  return {
    async evening(query) {
      const lines = query.competitionSlugs.flatMap((slug) =>
        (linesByCompetition[slug] ?? []).map((l) => ({ ...l, competitionSlug: slug })),
      );
      return tonightOf(lines, query);
    },
  };
}
