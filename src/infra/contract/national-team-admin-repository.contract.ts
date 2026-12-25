import { describe, expect, it } from "vitest";

import type { NationalTeamAdminRepository } from "@/application/national-team-admin";
import { NATIONAL_TEAM_DEFAULTS, type NationalTeamRules } from "@/domain/national-team";

export type NationalTeamAdminWorld = {
  admin: NationalTeamAdminRepository;
  player: NationalTeamAdminRepository;
  /** A competition starting in 80 days, in an app with at least one French woman and one man. */
  competitionSlug: string;
};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const rules = (change: Partial<NationalTeamRules> = {}): NationalTeamRules => ({
  ...NATIONAL_TEAM_DEFAULTS,
  opensOn: inDays(10).slice(0, 10),
  lockAt: inDays(40),
  teamSize: 2,
  minPerGender: 1,
  finalPoints: [10, 8, 6, 5, 4, 3, 2, 0],
  ...change,
});

/** Contract of the NationalTeamAdminRepository port (#2342), run against the fake AND Supabase. */
export function nationalTeamAdminRepositoryContract(
  name: string,
  world: () => Promise<NationalTeamAdminWorld>,
) {
  describe(`NationalTeamAdminRepository contract: ${name}`, () => {
    it("saves a draft, reads it back, publishes it and then refuses any change", async () => {
      const w = await world();
      const before = await w.admin.find(w.competitionSlug);
      expect(before.game).toBeNull();
      expect(before.french.women).toBeGreaterThan(0);
      expect(before.french.men).toBeGreaterThan(0);

      const draft = rules();
      await w.admin.save(w.competitionSlug, rules({ rareBonus: 5 }));
      await w.admin.save(w.competitionSlug, draft);
      expect((await w.admin.find(w.competitionSlug)).game).toEqual({ ...draft, publishedAt: null });

      await w.admin.publish(w.competitionSlug);
      expect((await w.admin.find(w.competitionSlug)).game?.publishedAt).not.toBeNull();
      const published = { code: "NATIONAL_TEAM_PUBLISHED" };
      await expect(w.admin.save(w.competitionSlug, rules())).rejects.toMatchObject(published);
      await expect(w.admin.publish(w.competitionSlug)).rejects.toMatchObject(published);
    });

    it("names the rule that does not hold", async () => {
      const w = await world();
      for (const [change, code] of [
        [{ lockAt: inDays(5) }, "NATIONAL_TEAM_DATES_INVALID"],
        [{ teamSize: 51 }, "NATIONAL_TEAM_SIZE_INVALID"],
        [{ minPerGender: 2 }, "NATIONAL_TEAM_GENDER_IMPOSSIBLE"],
        [{ selectionPoints: -1 }, "NATIONAL_TEAM_POINTS_INVALID"],
        [{ rareBelowPercent: 0 }, "NATIONAL_TEAM_RARE_INVALID"],
      ] as const) {
        await expect(w.admin.save(w.competitionSlug, rules(change))).rejects.toMatchObject({
          code,
        });
      }
      expect((await w.admin.find(w.competitionSlug)).game).toBeNull();
    });

    it("refuses to publish without a draft, or with a lock after the championship starts", async () => {
      const w = await world();
      await expect(w.admin.publish(w.competitionSlug)).rejects.toMatchObject({
        code: "NATIONAL_TEAM_NOT_FOUND",
      });
      await w.admin.save(w.competitionSlug, rules({ lockAt: inDays(82) }));
      await expect(w.admin.publish(w.competitionSlug)).rejects.toMatchObject({
        code: "NATIONAL_TEAM_DATES_INVALID",
      });
    });

    it("refuses a player and an unknown competition", async () => {
      const w = await world();
      const notAdmin = { code: "NOT_ADMIN" };
      await expect(w.player.find(w.competitionSlug)).rejects.toMatchObject(notAdmin);
      await expect(w.player.save(w.competitionSlug, rules())).rejects.toMatchObject(notAdmin);
      await expect(w.player.publish(w.competitionSlug)).rejects.toMatchObject(notAdmin);
      await expect(w.admin.find("nulle-part-9999")).rejects.toMatchObject({
        code: "COMPETITION_NOT_FOUND",
      });
    });
  });
}
