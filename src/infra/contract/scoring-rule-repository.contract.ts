import { describe, expect, it } from "vitest";

import type { ScoringRuleRepository } from "@/application/scoring-rules";

/** An admin session, a player session, and a way to put the changed value back. */
export type ScoringRuleWorld = {
  admin: ScoringRuleRepository;
  player: ScoringRuleRepository;
  /** A competition past its first lock, one still to lock. */
  underway: string;
  coming: string;
  /** Puts the marks back as they were, and takes the announcements of the corrections away. */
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

    it("saves several values at once for an admin, refuses a player and an unknown rule", async () => {
      const w = await world();
      const save = (value: number, key = "mark_near") => ({
        rules: [
          { key: "mark_exact", value },
          { key, value },
        ],
        announcement: null,
      });
      const marks = async () =>
        (await w.player.list()).filter((r) => r.key.startsWith("mark_")).map((r) => r.value);
      const before = await marks();
      try {
        expect(await w.player.save(save(9))).toBe("not_admin");
        expect(await w.admin.save(save(9, "no_such_rule"))).toBe("unknown");
        expect(await marks()).toEqual(before);

        expect(await w.admin.save(save(6))).toEqual({
          undoId: expect.stringMatching(/^[\w-]{36}$/),
        });
        expect(await marks()).toEqual([6, 6]);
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
        await w.admin.save({ rules: [{ key: "mark_exact", value: 7 }], announcement: null });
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
