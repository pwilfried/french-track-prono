import { isClubMinPlayers, MIN_CLUB_PLAYERS } from "@/domain/club-ranking";

import { UseCaseError } from "./errors";

/**
 * Port: the minimum of players for a club to be ranked (#1321), one for the whole game. Real
 * adapter = Supabase (everyone reads it, only an admin of the app sets it, with a line in the
 * admin log); fake = in memory.
 */
export interface ClubRankingSettingsRepository {
  minPlayers(): Promise<number>;
  /** Admin only. */
  setMinPlayers(minPlayers: number): Promise<void>;
}

/** The minimum of players of the club ranking; the default one (3) when it cannot be read. */
export function getClubMinPlayers(ports: { clubSettings: ClubRankingSettingsRepository }) {
  return {
    async execute(): Promise<number> {
      try {
        return await ports.clubSettings.minPlayers();
      } catch (error) {
        if (error instanceof UseCaseError) return MIN_CLUB_PLAYERS;
        throw error;
      }
    },
  };
}

/** Sets the minimum (admins of the app only): a whole number from 2 to 10. */
export function setClubMinPlayers(ports: { clubSettings: ClubRankingSettingsRepository }) {
  return {
    async execute(input: { minPlayers: number }): Promise<void> {
      if (!isClubMinPlayers(input.minPlayers)) throw new UseCaseError("CLUB_MIN_PLAYERS_INVALID");
      await ports.clubSettings.setMinPlayers(input.minPlayers);
    },
  };
}
