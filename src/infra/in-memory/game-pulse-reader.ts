import { UseCaseError } from "@/application/errors";
import type { GamePulseReader } from "@/application/game-pulse";
import { ZERO_PULSE, type GamePulseCounts } from "@/domain/admin-dashboard";

/** Test double of the GamePulseReader port (#1293): counts set by hand, a sign-up counted. */
export function createInMemoryGamePulseStore(initial: Partial<GamePulseCounts> = {}) {
  const counts: GamePulseCounts = { ...ZERO_PULSE, ...initial };
  return {
    signUp() {
      counts.newWeek += 1;
      counts.activeWeek += 1;
    },
    reader(session: { admin: boolean }): GamePulseReader {
      return {
        async read() {
          if (!session.admin) throw new UseCaseError("NOT_ADMIN");
          return { ...counts };
        },
      };
    },
  };
}
