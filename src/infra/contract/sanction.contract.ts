import { describe, expect, it } from "vitest";

import type { SanctionRepository } from "@/application/sanctions";

export type SanctionWorld = {
  player: SanctionRepository;
  other: SanctionRepository;
  /** Gives the player a sanction that started and ends in so many days (null: no end). */
  give(sanction: {
    kind: "warning" | "suspension";
    reason: string;
    startedDaysAgo: number;
    endsInDays: number | null;
  }): Promise<void>;
};

/** Contract of the SanctionRepository port (#2387), run against the fake AND Supabase. */
export function sanctionContract(name: string, world: () => Promise<SanctionWorld>) {
  describe(`SanctionRepository contract: ${name}`, () => {
    it("tells a warned player why, until they close it, and nobody else", async () => {
      const w = await world();
      const reason = "<b>Pseudo</b> inapproprié";
      await w.give({ kind: "warning", reason, startedDaysAgo: 0, endsInDays: null });

      const [warning] = await w.player.listMine();
      expect(warning).toMatchObject({
        kind: "warning",
        reason,
        endsAt: null,
        running: false,
        read: false,
        newPseudo: null,
      });
      expect(await w.other.listMine()).toEqual([]);

      await w.other.markRead(warning!.id);
      expect((await w.player.listMine())[0]!.read).toBe(false);
      await w.player.markRead(warning!.id);
      expect((await w.player.listMine())[0]!.read).toBe(true);
    });

    it("keeps a running suspension to be told, and closes the message of one that is over", async () => {
      const w = await world();
      await w.give({ kind: "suspension", reason: "Finie", startedDaysAgo: 9, endsInDays: -2 });
      await w.give({ kind: "suspension", reason: "En cours", startedDaysAgo: 1, endsInDays: 6 });

      const mine = await w.player.listMine();
      const running = mine.find((s) => s.reason === "En cours")!;
      const over = mine.find((s) => s.reason === "Finie")!;
      expect(running.running).toBe(true);
      expect(over.running).toBe(false);
      const days = (running.endsAt!.getTime() - running.startsAt.getTime()) / 86_400_000;
      expect(days).toBeCloseTo(7, 3);

      await w.player.markRead(running.id);
      await w.player.markRead(over.id);
      const after = await w.player.listMine();
      expect(after.find((s) => s.id === running.id)!.read).toBe(false);
      expect(after.find((s) => s.id === over.id)!.read).toBe(true);
    });

    it("has no end for a suspension for good", async () => {
      const w = await world();
      await w.give({ kind: "suspension", reason: "Triche", startedDaysAgo: 0, endsInDays: null });
      expect((await w.player.listMine())[0]).toMatchObject({ endsAt: null, running: true });
    });
  });
}
