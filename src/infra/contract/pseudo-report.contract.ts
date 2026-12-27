import { describe, expect, it } from "vitest";

import type { PseudoReportRepository } from "@/application/pseudo-reports";

export type PseudoReportWorld = {
  player: PseudoReportRepository;
  other: PseudoReportRepository;
  playerPseudo: string;
  /** The pseudo of a third player, who reports nobody. */
  targetPseudo: string;
  /** The third player takes another pseudo (a new one by default); returns it. */
  renameTarget(pseudo?: string): Promise<string>;
  /** Many other players; returns their pseudos. */
  addPlayers(count: number): Promise<string[]>;
};

/** Contract of the PseudoReportRepository port (#2388), run against the fake AND Supabase. */
export function pseudoReportContract(name: string, world: () => Promise<PseudoReportWorld>) {
  describe(`PseudoReportRepository contract: ${name}`, () => {
    it("keeps one report per player and pseudo, known to the one who sent it only", async () => {
      const w = await world();
      expect(await w.player.report(w.targetPseudo, "offensive")).toBe("done");
      expect(await w.player.report(w.targetPseudo, "advertising")).toBe("done");
      expect(await w.player.listMine()).toEqual([w.targetPseudo]);
      expect(await w.other.listMine()).toEqual([]);
    });

    it("lets a pseudo changed since be reported again", async () => {
      const w = await world();
      const former = w.targetPseudo;
      await w.player.report(former, "offensive");
      const pseudo = await w.renameTarget();
      expect(await w.player.listMine()).toEqual([]);
      expect(await w.player.report(former, "offensive")).toBe("unknown");
      expect(await w.player.report(pseudo, "impersonation")).toBe("done");
      expect(await w.player.listMine()).toEqual([pseudo]);
    });

    it("keeps the report of a pseudo written otherwise since", async () => {
      const w = await world();
      await w.player.report(w.targetPseudo, "offensive");
      const variant = await w.renameTarget(`${w.targetPseudo.toUpperCase()}.`);
      expect(await w.player.listMine()).toEqual([variant]);
      expect(await w.player.report(variant, "offensive")).toBe("done");
      expect(await w.player.listMine()).toEqual([variant]);
    });

    it("refuses one's own pseudo and a pseudo nobody has", async () => {
      const w = await world();
      expect(await w.player.report(w.playerPseudo, "offensive")).toBe("unknown");
      expect(await w.player.report(`Personne ${crypto.randomUUID()}`, "offensive")).toBe("unknown");
    });

    it("stops at 20 reports a day", async () => {
      const w = await world();
      const pseudos = await w.addPlayers(21);
      for (const pseudo of pseudos.slice(0, 20)) {
        expect(await w.player.report(pseudo, "advertising")).toBe("done");
      }
      expect(await w.player.report(pseudos[20]!, "advertising")).toBe("too_many");
      expect(await w.player.report(pseudos[0]!, "advertising")).toBe("done");
    });
  });
}
