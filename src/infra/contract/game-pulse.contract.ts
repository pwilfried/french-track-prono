import { describe, expect, it } from "vitest";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import type { GamePulseReader } from "@/application/game-pulse";

/** An admin and a player `fan`, each with their own session; `signUp` brings a new player in. */
export type GamePulseWorld = {
  admin: GamePulseReader;
  fan: GamePulseReader;
  signUp: () => Promise<void>;
};

async function codeOf(run: Promise<unknown>): Promise<ErrorCode | null> {
  try {
    await run;
  } catch (error) {
    if (error instanceof UseCaseError) return error.code;
    throw error;
  }
  return null;
}

/**
 * Contract of the GamePulseReader port (#1293), run against the in-memory fake AND Supabase. The
 * local database is shared by every test: the counts are compared, never expected exactly.
 */
export function gamePulseContract(name: string, world: () => Promise<GamePulseWorld>) {
  describe(`GamePulseReader contract: ${name}`, () => {
    it("refuses a player who is not an admin", async () => {
      const w = await world();
      expect(await codeOf(w.fan.read())).toBe("NOT_ADMIN");
    });

    it("gives the admin counts, the predictors of an evening never above its players", async () => {
      const w = await world();
      const counts = await w.admin.read();
      for (const value of Object.values(counts)) {
        expect(Number.isInteger(value) && value >= 0).toBe(true);
      }
      expect(counts.eveningPredictors).toBeLessThanOrEqual(counts.eveningPlayers);
      expect(counts.priorPredictors).toBeLessThanOrEqual(counts.priorPlayers);
    });

    it("counts a player who signs up among the new and the active players of the week", async () => {
      const w = await world();
      const before = await w.admin.read();
      await w.signUp();
      const after = await w.admin.read();
      expect(after.newWeek).toBeGreaterThan(before.newWeek);
      expect(after.activeWeek).toBeGreaterThan(before.activeWeek);
    });
  });
}
