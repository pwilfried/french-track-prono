import { type PredictionJoker } from "@/domain/league-jokers";

import type { LeagueJokerRepository } from "./league-jokers";
import type { LeagueRepository } from "./leagues";

/** A joker of the player back in their hand, in one league (#2302). */
export type ReturnedJoker = {
  leagueId: string;
  leagueName: string;
  joker: PredictionJoker;
  /** Already played again on another event. */
  replayed: boolean;
};

/** The player's jokers given back by the cancellation of an event, league by league. */
export function getReturnedJokers(ports: {
  leagues: Pick<LeagueRepository, "listMine">;
  jokers: Pick<LeagueJokerRepository, "plays">;
}) {
  return {
    async execute(input: {
      userId: string;
      eventId: string;
      competitionSlug: string;
    }): Promise<ReturnedJoker[]> {
      const leagues = (await ports.leagues.listMine()).filter((l) =>
        l.competitionSlugs.includes(input.competitionSlug),
      );
      const found = await Promise.all(
        leagues.map(async (league) => {
          const mine = (await ports.jokers.plays(league.id)).filter(
            (p) => p.userId === input.userId,
          );
          return mine
            .filter((p) => p.eventId === input.eventId && p.failed)
            .map(({ joker }) => ({
              leagueId: league.id,
              leagueName: league.name,
              joker,
              replayed: mine.some((p) => p.joker === joker && !p.failed),
            }));
        }),
      );
      return found.flat().sort((a, b) => a.leagueName.localeCompare(b.leagueName, "fr"));
    },
  };
}
