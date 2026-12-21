import { describe, expect, it } from "vitest";

import type { ClubRankingSettingsRepository } from "@/application/club-ranking-settings";
import { UseCaseError } from "@/application/errors";

/** `admin` is an admin of the app, `player` is not; `restore` puts the minimum back. */
export type ClubRankingSettingsWorld = {
  admin: ClubRankingSettingsRepository;
  player: ClubRankingSettingsRepository;
  restore: () => Promise<void>;
};

/** Contract of the ClubRankingSettingsRepository port (#1321): fake AND Supabase. */
export function clubRankingSettingsContract(
  name: string,
  world: () => Promise<ClubRankingSettingsWorld>,
) {
  describe(`ClubRankingSettingsRepository contract: ${name}`, () => {
    it("lets an admin set the minimum, read back by every player", async () => {
      const w = await world();
      try {
        await w.admin.setMinPlayers(6);

        expect(await w.player.minPlayers()).toBe(6);
      } finally {
        await w.restore();
      }
    });

    it("refuses a player who sets the minimum, and keeps it", async () => {
      const w = await world();
      try {
        const before = await w.player.minPlayers();

        await expect(w.player.setMinPlayers(7)).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
        expect(await w.player.minPlayers()).toBe(before);
      } finally {
        await w.restore();
      }
    });
  });
}
