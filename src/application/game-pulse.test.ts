import { describe, expect, it } from "vitest";

import { ZERO_PULSE, type GamePulseCounts } from "@/domain/admin-dashboard";

import { UseCaseError } from "./errors";
import { getGamePulse, type GamePulseReader } from "./game-pulse";

/** The port as the database answers: the counts to an admin, NOT_ADMIN to anyone else. */
const readerOf = (counts: Partial<GamePulseCounts>, admin = true): GamePulseReader => ({
  async read() {
    if (!admin) throw new UseCaseError("NOT_ADMIN");
    return { ...ZERO_PULSE, ...counts };
  },
});

describe("game pulse of the dashboard", () => {
  it("gives the admin the tiles computed from the counts of the database", async () => {
    // Given an evening where 30 of the 40 active players predicted, and 20 of 40 the one before
    const reader = readerOf({
      eveningPredictors: 30,
      eveningPlayers: 40,
      priorPredictors: 20,
      priorPlayers: 40,
      newWeek: 4,
      newPriorWeek: 6,
    });

    // When the admin opens the dashboard
    const pulse = await getGamePulse({ pulse: reader }).execute();

    // Then the turnout and the new players come with their trends
    expect(pulse.turnout).toEqual({ share: 75, change: 25 });
    expect(pulse.newPlayers).toEqual({ count: 4, change: -2 });
  });

  it("refuses a player who is not an admin", async () => {
    await expect(getGamePulse({ pulse: readerOf({}, false) }).execute()).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});
