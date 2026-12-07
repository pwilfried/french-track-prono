import { describe, expect, it } from "vitest";

import type { FamilyRankingRepository } from "@/application/family-ranking";

export type FamilyRankingWorld = {
  /** What another player reads. */
  families: FamilyRankingRepository;
  /** A new player who practises these disciplines, agreeing or not; returns their id. */
  enrol(disciplines: string[], agreed: boolean): Promise<string>;
};

/** Contract of the FamilyRankingRepository port (#1342): only the players who agreed appear. */
export function familyRankingContract(name: string, world: () => Promise<FamilyRankingWorld>) {
  describe(`FamilyRankingRepository contract: ${name}`, () => {
    it("lists a sprinter who agreed among the cheetahs, and only there", async () => {
      const w = await world();
      const id = await w.enrol(["100 m", "200 m"], true);
      expect(await w.families.members("guepard")).toContain(id);
      expect(await w.families.members("kangourou")).not.toContain(id);
    });

    it("never lists a player who did not agree", async () => {
      const w = await world();
      const id = await w.enrol(["100 m", "Javelot"], false);
      expect(await w.families.members("guepard")).not.toContain(id);
      expect(await w.families.members("ours")).not.toContain(id);
    });

    it("counts each player who agreed once in each of their families", async () => {
      const w = await world();
      const before = await w.families.counts();
      await w.enrol(["Triple saut", "Saut en longueur", "Saut à la perche"], true);
      await w.enrol(["Triple saut"], false);
      const after = await w.families.counts();
      expect((after.kangourou ?? 0) - (before.kangourou ?? 0)).toBe(1);
      expect((after.chat ?? 0) - (before.chat ?? 0)).toBe(1);
    });
  });
}
