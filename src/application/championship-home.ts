import { championshipHomeCard, type ChampionshipHomeFacts } from "@/domain/championship-home";

/**
 * Port: what the signed-in player has in the games of the championships, their own data only
 * (#2345). Real adapter = Supabase (the player's session), fake = in memory.
 */
export interface ChampionshipHomeRepository {
  /** The championships with a game still open or a recent result; none for a blocked player. */
  mine(): Promise<ChampionshipHomeFacts[]>;
}

type Ports = { championshipHome: ChampionshipHomeRepository };

/** The card of the home; null when there is nothing to do nor a fresh result. */
export function getChampionshipHomeCard(ports: Ports) {
  return {
    execute: async ({ now }: { now: Date }) =>
      championshipHomeCard(await ports.championshipHome.mine(), now),
  };
}
