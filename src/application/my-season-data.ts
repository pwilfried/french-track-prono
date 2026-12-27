import type { SeasonLine } from "@/domain/player-season";

/**
 * What the profile reads of the season (#1853), for the signed-in player only, over the
 * competitions given: their place in the general ranking, their own score lines and predictions,
 * and the events of the season without any other player's data.
 */
export type MySeasonData = {
  /** Place in the general ranking (R9); null when the player has no score line. */
  rank: number | null;
  /** Players with a score line in the general ranking. */
  players: number;
  points: number;
  /** The player's own score lines, with their event. */
  lines: SeasonLine[];
  /** Every computed event (any player has a line on it) and the points of all players on it. */
  computedEvents: { eventId: string; startsAt: string; points: number }[];
  /** The finals of the season with their competition, soonest first; a cancelled one is left out. */
  finals: { eventId: string; startsAt: string; competitionSlug: string }[];
  /** Events the player predicted. */
  predictedEventIds: string[];
  /** Events where the player's winner pick was right and is French. */
  frenchWinnerEventIds: string[];
};

/**
 * Port: the season of the profile in one read, whatever the number of competitions (#1853). Real
 * adapter = the Supabase function `my_season` (the caller's own data, from the session), fake =
 * in memory.
 */
export interface MySeasonReader {
  read(userId: string, competitionSlugs: string[]): Promise<MySeasonData>;
}
