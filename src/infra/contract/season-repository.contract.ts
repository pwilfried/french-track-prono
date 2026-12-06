import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import type { SeasonRepository } from "@/application/season";

/** `admin` is an admin of the app, `player` is not; `restore` puts the cutover back after a test. */
export type SeasonWorld = {
  admin: SeasonRepository;
  player: SeasonRepository;
  restore: () => Promise<void>;
};

/** Contract of the SeasonRepository port (#1225), run against the in-memory fake AND Supabase. */
export function seasonRepositoryContract(name: string, world: () => Promise<SeasonWorld>) {
  describe(`SeasonRepository contract: ${name}`, () => {
    it("lets an admin set the cutover, read back by every player", async () => {
      const w = await world();
      try {
        await w.admin.setCutover({ month: 11, day: 15 });

        expect(await w.player.cutover()).toEqual({ month: 11, day: 15 });
      } finally {
        await w.restore();
      }
    });

    it("refuses a player who sets the cutover, and keeps it", async () => {
      const w = await world();
      try {
        const before = await w.player.cutover();

        await expect(w.player.setCutover({ month: 11, day: 15 })).rejects.toEqual(
          new UseCaseError("NOT_ADMIN"),
        );
        expect(await w.player.cutover()).toEqual(before);
      } finally {
        await w.restore();
      }
    });
  });
}
