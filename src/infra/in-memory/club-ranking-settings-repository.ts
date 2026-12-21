import type { ClubRankingSettingsRepository } from "@/application/club-ranking-settings";
import { UseCaseError } from "@/application/errors";
import { MIN_CLUB_PLAYERS } from "@/domain/club-ranking";

/**
 * Test double of the ClubRankingSettingsRepository port, with the rules of the database: everyone
 * reads the minimum, only an admin sets it, and each change leaves a line in the admin log.
 */
export function createInMemoryClubRankingSettingsStore(fixture: { admins?: string[] } = {}) {
  let minPlayers = MIN_CLUB_PLAYERS;
  const log: { adminId: string; from: number; to: number }[] = [];
  return {
    /** The admin log lines of the changes. */
    log: () => structuredClone(log),
    session(userId: string | null): ClubRankingSettingsRepository {
      return {
        async minPlayers() {
          return minPlayers;
        },
        async setMinPlayers(next) {
          if (!userId || !fixture.admins?.includes(userId)) throw new UseCaseError("NOT_ADMIN");
          log.push({ adminId: userId, from: minPlayers, to: next });
          minPlayers = next;
        },
      };
    },
  };
}
