import type { ChampionshipHomeRepository } from "@/application/championship-home";
import type { ChampionshipHomeFacts } from "@/domain/championship-home";

/** Test double of the ChampionshipHomeRepository port: what one player has, as given. */
export function createInMemoryChampionshipHome(
  championships: ChampionshipHomeFacts[],
): ChampionshipHomeRepository {
  return { mine: async () => structuredClone(championships) };
}
