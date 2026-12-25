import { describe, expect, it } from "vitest";

import type { NationalTeamRepository } from "@/application/national-team";

export type NationalTeamWorld = {
  ana: NationalTeamRepository;
  bob: NationalTeamRepository;
  /**
   * An open game: four athletes, at least one per gender, otherwise the proposed rules. The app
   * holds « Fa », « Fb », « Fc », « Fd » (women) and « Ma », « Mb » (men), each `… ${tag}`; Fa runs the
   * 200 m, then the 100 m.
   */
  openSlug: string;
  /** A published game that opens in 5 days. */
  soonSlug: string;
  tag: string;
  /** The lock of the open game passes. */
  lock: () => Promise<void>;
};

/** Contract of the NationalTeamRepository port (#2098), run against the fake AND Supabase. */
export function nationalTeamRepositoryContract(
  name: string,
  world: () => Promise<NationalTeamWorld>,
) {
  describe(`NationalTeamRepository contract: ${name}`, () => {
    /** The world, with the ids of its athletes and the names of a player's team. */
    const start = async () => {
      const w = await world();
      const athletes = await w.ana.athletes(w.openSlug);
      return {
        ...w,
        athletes,
        id: (who: string) => athletes.find((a) => a.name === `${who} ${w.tag}`)!.athleteId,
        team: async (player: NationalTeamRepository) =>
          (await player.find(w.openSlug))!.picks.map((p) => p.name.split(" ")[0]),
      };
    };

    it("saves each pick on its own, for its player only, until the lock", async () => {
      const w = await start();
      const before = await w.ana.find(w.openSlug);
      expect(before).toMatchObject({
        teamSize: 4,
        minPerGender: 1,
        selectionPoints: 1,
        rareBonus: 2,
        rareBelowPercent: 10,
        rareMinPlayers: 50,
        finalPoints: [8, 7, 6, 5, 4, 3, 2, 1],
        picks: [],
      });
      await w.ana.setPick(w.openSlug, w.id("Ma"), true);
      await w.ana.setPick(w.openSlug, w.id("Fa"), true);
      await w.ana.setPick(w.openSlug, w.id("Fa"), true);
      expect(await w.team(w.ana)).toEqual(["Ma", "Fa"]);
      expect(await w.team(w.bob)).toEqual([]);
      await w.ana.setPick(w.openSlug, w.id("Ma"), false);
      await w.ana.setPick(w.openSlug, w.id("Ma"), false);
      expect((await w.ana.find(w.openSlug))?.picks).toEqual([
        {
          athleteId: w.id("Fa"),
          name: `Fa ${w.tag}`,
          gender: "F",
          disciplines: [
            { name: "200 m", family: "sprint" },
            { name: "100 m", family: "sprint" },
          ],
        },
      ]);

      await w.lock();
      const locked = { code: "NATIONAL_TEAM_LOCKED" };
      await expect(w.ana.setPick(w.openSlug, w.id("Mb"), true)).rejects.toMatchObject(locked);
      await expect(w.ana.setPick(w.openSlug, w.id("Fa"), false)).rejects.toMatchObject(locked);
      expect(await w.team(w.ana)).toEqual(["Fa"]);
    });

    it("keeps the places the other gender needs, then stops at the size of the team", async () => {
      const w = await start();
      for (const who of ["Fa", "Fb", "Fc"]) await w.ana.setPick(w.openSlug, w.id(who), true);
      await expect(w.ana.setPick(w.openSlug, w.id("Fd"), true)).rejects.toMatchObject({
        code: "NATIONAL_TEAM_GENDER_FULL",
      });
      // Two tabs at once: one place, one athlete.
      const both = await Promise.allSettled(
        ["Ma", "Mb"].map((who) => w.ana.setPick(w.openSlug, w.id(who), true)),
      );
      expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(both.find((r) => r.status === "rejected")?.reason).toMatchObject({
        code: "NATIONAL_TEAM_COMPLETE",
      });
      expect(await w.team(w.ana)).toHaveLength(4);
    });

    it("refuses who is not a French athlete of the app", async () => {
      const w = await start();
      const invalid = { code: "NATIONAL_TEAM_ATHLETE_INVALID" };
      const pick = (id: string) => w.ana.setPick(w.openSlug, id, true);
      await expect(pick(crypto.randomUUID())).rejects.toMatchObject(invalid);
      await expect(pick("pas-un-id")).rejects.toMatchObject(invalid);
    });

    it("shows and takes nothing before the opening", async () => {
      const w = await start();
      for (const slug of [w.soonSlug, "nulle-part-9999"]) {
        expect(await w.ana.find(slug)).toBeNull();
        expect(await w.ana.athletes(slug)).toEqual([]);
        await expect(w.ana.setPick(slug, w.id("Fa"), true)).rejects.toMatchObject({
          code: "NATIONAL_TEAM_NOT_OPEN",
        });
      }
    });
  });
}
