import { describe, expect, it } from "vitest";

import type { ConsentRepository } from "@/application/consents";

export type ConsentWorld = {
  userId: string;
  consents: ConsentRepository;
  /** Another player's view, to check privacy. */
  other: { userId: string; consents: ConsentRepository };
};

/** Contract of the ConsentRepository port (#1341). */
export function consentRepositoryContract(name: string, world: () => Promise<ConsentWorld>) {
  describe(`ConsentRepository contract: ${name}`, () => {
    it("starts with nothing accepted", async () => {
      const w = await world();
      expect(await w.consents.listMine(w.userId)).toEqual([]);
    });

    it("keeps each version accepted with its date", async () => {
      const w = await world();
      const before = Date.now();

      await w.consents.accept(w.userId, [
        { text: "terms", version: "2026-12-06" },
        { text: "privacy", version: "2026-12-06" },
      ]);

      const mine = await w.consents.listMine(w.userId);
      expect(mine.map((a) => `${a.text} ${a.version}`).sort()).toEqual([
        "privacy 2026-12-06",
        "terms 2026-12-06",
      ]);
      for (const a of mine) expect(a.acceptedAt.getTime()).toBeGreaterThan(before - 60_000);
    });

    it("keeps the first date when a version is accepted again, and adds a new version", async () => {
      const w = await world();
      await w.consents.accept(w.userId, [{ text: "terms", version: "2026-12-06" }]);
      const [first] = await w.consents.listMine(w.userId);

      await w.consents.accept(w.userId, [
        { text: "terms", version: "2026-12-06" },
        { text: "terms", version: "2027-03-01" },
      ]);

      const mine = await w.consents.listMine(w.userId);
      expect(mine).toHaveLength(2);
      const again = mine.find((a) => a.version === "2026-12-06");
      expect(again?.acceptedAt.toISOString()).toBe(first.acceptedAt.toISOString());
    });

    it("keeps the consents private to the player", async () => {
      const w = await world();
      await w.consents.accept(w.userId, [{ text: "terms", version: "2026-12-06" }]);
      expect(await w.other.consents.listMine(w.userId)).toEqual([]);
    });
  });
}
