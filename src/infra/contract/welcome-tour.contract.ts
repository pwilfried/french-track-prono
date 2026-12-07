import { describe, expect, it } from "vitest";

import type { PlayerDetailsRepository } from "@/application/player-details";
import type { WelcomeTourRepository } from "@/application/welcome-tour";

export type WelcomeTourWorld = {
  userId: string;
  tours: WelcomeTourRepository;
  details: PlayerDetailsRepository;
  /** Another player's view, to check privacy. */
  other: { userId: string; tours: WelcomeTourRepository };
};

/** Contract of the WelcomeTourRepository port (#1340). */
export function welcomeTourContract(name: string, world: () => Promise<WelcomeTourWorld>) {
  describe(`WelcomeTourRepository contract: ${name}`, () => {
    it("starts with the tour not seen", async () => {
      const w = await world();
      expect(await w.tours.seenAt(w.userId)).toBeNull();
    });

    it("remembers when the tour was left, keeping the other details", async () => {
      const w = await world();
      await w.details.save(w.userId, {
        sex: "F",
        disciplines: ["800 m"],
        clubId: null,
        familyRanking: false,
      });
      const at = new Date("2026-12-06T12:00:00.000Z");

      await w.tours.markSeen(w.userId, at);

      expect((await w.tours.seenAt(w.userId))?.toISOString()).toBe(at.toISOString());
      expect(await w.details.find(w.userId)).toMatchObject({ sex: "F", disciplines: ["800 m"] });
    });

    it("keeps the marker when the details are saved again", async () => {
      const w = await world();
      const at = new Date("2026-12-06T12:00:00.000Z");
      await w.tours.markSeen(w.userId, at);

      await w.details.save(w.userId, {
        sex: null,
        disciplines: ["100 m"],
        clubId: null,
        familyRanking: false,
      });

      expect((await w.tours.seenAt(w.userId))?.toISOString()).toBe(at.toISOString());
    });

    it("keeps the marker private to the player", async () => {
      const w = await world();
      await w.tours.markSeen(w.userId, new Date("2026-12-06T12:00:00.000Z"));
      expect(await w.other.tours.seenAt(w.userId)).toBeNull();
    });
  });
}
