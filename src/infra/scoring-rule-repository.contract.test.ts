import { describe, expect, it } from "vitest";

import { JOKER_SETTINGS, VALUED_JOKERS, jokerRuleKey } from "@/domain/joker-values";
import { SCALE_KEYS, scaleBounds } from "@/domain/scale";

import { createTestCompetition, sql } from "./contract/database";
import { scoringRuleRepositoryContract } from "./contract/scoring-rule-repository.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";
import { createInMemoryScoringRuleStore, createSupabaseScoringRuleRepository } from "./index";

scoringRuleRepositoryContract("in-memory fake", async () => {
  const at = (ms: number) => new Date(Date.now() + ms).toISOString();
  const store = createInMemoryScoringRuleStore(
    [
      { key: "exact_slot", value: 3 },
      { key: "odds_exact", value: 3 },
      { key: "mark_exact", value: 5 },
      { key: "mark_near", value: 2 },
    ],
    [
      { slug: "underway", firstLockAt: at(-3_600_000) },
      { slug: "coming", firstLockAt: at(3_600_000) },
    ],
  );
  return {
    underway: "underway",
    coming: "coming",
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
    restore: async () => {},
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  scoringRuleRepositoryContract("Supabase (local)", async () => {
    const [admin, player] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    const value = (key: string) => sql(`select value from scoring_rules where key = '${key}'`);
    const before = ["mark_exact", "mark_near"].map((key) => [key, value(key)]);
    const underway = createTestCompetition({ open: 1, locked: 1 }).competitionSlug;
    return {
      underway,
      coming: createTestCompetition({ open: 1 }).competitionSlug,
      admin: createSupabaseScoringRuleRepository(admin.client),
      player: createSupabaseScoringRuleRepository(player.client),
      restore: async () => {
        for (const [key, was] of before) {
          sql(`update scoring_rules set value = ${was} where key = '${key}'`);
        }
        sql(`delete from announcements where title = 'Barème ${underway}'`);
      },
    };
  });
  describe("the scale of the database (#1311, #2550)", () => {
    it("has the bounds of the app", () => {
      const rows = sql(`select json_object_agg(key, json_build_object('min', min_value,
          'max', max_value, 'step', step)) from scoring_rules where step is not null`);
      const jokers = VALUED_JOKERS.map((joker) => {
        const { min, max, step } = JOKER_SETTINGS[joker];
        return [jokerRuleKey(joker), { min, max, step }];
      });
      const rules = SCALE_KEYS.map((key) => {
        const { min, max, unit } = scaleBounds(key)!;
        return [key, { min, max, step: unit }];
      });
      expect(JSON.parse(rows)).toEqual(Object.fromEntries([...jokers, ...rules]));
    });
  });
} else {
  describe("Supabase scoring rule repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
