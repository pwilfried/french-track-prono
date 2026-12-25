import { describe, expect, it } from "vitest";

import type { ScoringRuleRepository } from "@/application/scoring-rules";

/** An admin session, a player session, and a way to put the changed value back. */
export type ScoringRuleWorld = {
  admin: ScoringRuleRepository;
  player: ScoringRuleRepository;
  /** A competition past its first lock, one still to lock. */
  underway: string;
  coming: string;
  /** Puts mark_exact back as it was, and takes the announcements of the corrections away. */
  restore: () => Promise<void>;
};

/** Contract of the ScoringRuleRepository port, run against the in-memory fake AND Supabase. */
export function scoringRuleRepositoryContract(
  name: string,
  world: () => Promise<ScoringRuleWorld>,
) {
  describe(`ScoringRuleRepository contract: ${name}`, () => {
    it("lists the scale with the v0.9 values for odds and marks", async () => {
      const w = await world();
      const rules = new Map((await w.player.list()).map((r) => [r.key, r.value]));

      expect(rules.get("exact_slot")).toBe(3);
      expect(rules.get("odds_exact")).toBe(3);
      expect(rules.get("mark_near")).toBe(2);
    });

    it("lets an admin change a value, refuses a player and an unknown rule", async () => {
      const w = await world();
      try {
        expect(await w.player.set("mark_exact", 9)).toBe("not_admin");
        expect(await w.admin.set("no_such_rule", 2)).toBe("unknown");
        expect(await w.admin.set("mark_exact", 6)).toBe("saved");

        expect((await w.player.list()).find((r) => r.key === "mark_exact")?.value).toBe(6);
      } finally {
        await w.restore();
      }
    });

    it("leaves a change to the competitions still to lock, and corrects the one under way", async () => {
      const w = await world();
      const markExact = async (slug: string) =>
        (await w.player.ofCompetition(slug)).find((r) => r.key === "mark_exact")?.value;
      const correction = (competitionSlug: string, key = "mark_exact") => ({
        competitionSlug,
        rules: [{ key, value: 8 }],
        reason: "Erreur de saisie",
        announcement: { title: `Barème ${w.underway}`, subtitle: null },
        notify: false,
      });
      const before = await markExact(w.underway);
      try {
        await w.admin.set("mark_exact", 7);
        expect(await markExact(w.underway)).toBe(before);
        expect(await markExact(w.coming)).toBe(7);

        expect(await w.player.correct(correction(w.underway))).toBe("not_admin");
        expect(await w.admin.correct(correction("no-such-competition"))).toBe(
          "competition_not_found",
        );
        expect(await w.admin.correct(correction(w.coming))).toBe("not_underway");
        expect(await w.admin.correct(correction(w.underway, "no_such_rule"))).toBe("unknown");
        expect(await markExact(w.underway)).toBe(before);

        expect(await w.admin.correct(correction(w.underway))).toBe("saved");
        expect(await markExact(w.underway)).toBe(8);
        expect(await markExact(w.coming)).toBe(8);
        expect(await w.player.ofCompetition("no-such-competition")).toEqual([]);
      } finally {
        await w.restore();
      }
    });
  });
}
