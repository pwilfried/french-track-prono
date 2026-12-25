import { describe, expect, it } from "vitest";

import type { NationalSelectionRepository } from "@/application/national-selection";
import type { NationalTeamRepository } from "@/application/national-team";
import { utcToParis } from "@/domain/competition";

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
  /** The real selection of these games (#2343), for an admin and for a player. */
  admin: NationalSelectionRepository;
  notAdmin: NationalSelectionRepository;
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

    it("shows the real selection once locked: a player's own points and the great absent", async () => {
      const w = await start();
      for (const who of ["Fa", "Ma"]) await w.ana.setPick(w.openSlug, w.id(who), true);
      await w.bob.setPick(w.openSlug, w.id("Fa"), true);
      const today = utcToParis(new Date().toISOString()).slice(0, 10);
      const wave = (...who: string[]) => ({
        announcedOn: today,
        nextOn: null,
        selected: who.map((name) => ({ athleteId: w.id(name), points: 1, rare: false })),
        greatAbsent: { athleteId: w.id("Ma"), percent: 50 },
      });

      // Before the lock: the number of players, no share, nothing to publish.
      expect(await w.admin.find(w.openSlug)).toMatchObject({
        players: 2,
        counts: null,
        published: null,
        rules: { selectionPoints: 1, rareBonus: 2, rareBelowPercent: 10, rareMinPlayers: 50 },
      });
      await expect(w.admin.publish(w.openSlug, wave("Fa"))).rejects.toMatchObject({
        code: "NATIONAL_SELECTION_TOO_EARLY",
      });

      await w.lock();
      const sheet = await w.admin.find(w.openSlug);
      expect(sheet?.counts?.map((c) => [c.athleteId, c.picks]).sort()).toEqual(
        [
          [w.id("Fa"), 2],
          [w.id("Ma"), 1],
        ].sort(),
      );
      expect(sheet?.french.find((a) => a.athleteId === w.id("Fb"))).toMatchObject({
        gender: "F",
        variants: [],
      });
      expect((await w.ana.find(w.openSlug))?.announcement).toBeNull();

      await w.admin.publish(w.openSlug, wave("Fa", "Fb"));
      expect((await w.ana.find(w.openSlug))?.announcement).toMatchObject({
        announcedOn: today,
        nextOn: null,
        selected: [{ athleteId: w.id("Fa"), points: 1, rare: false }],
        greatAbsent: { athleteId: w.id("Ma"), gender: "M", percent: 50 },
      });

      // A second wave replaces the list.
      await w.admin.publish(w.openSlug, { ...wave("Fa", "Fb", "Ma"), greatAbsent: null });
      expect((await w.admin.find(w.openSlug))?.published).toMatchObject({
        announcedOn: today,
        athletes: ["Fa", "Fb", "Ma"].map((who) => ({ athleteId: w.id(who) })),
      });
      const after = (await w.ana.find(w.openSlug))?.announcement;
      expect(after?.selected).toHaveLength(2);
      expect(after?.greatAbsent).toBeNull();

      await expect(
        w.admin.publish(w.openSlug, {
          ...wave("Fa"),
          selected: [{ athleteId: crypto.randomUUID(), points: 1, rare: false }],
        }),
      ).rejects.toMatchObject({ code: "NATIONAL_SELECTION_TO_CHECK" });
      await expect(
        w.admin.publish(w.openSlug, { ...wave("Fb"), nextOn: today }),
      ).rejects.toMatchObject({ code: "NATIONAL_SELECTION_DATES_INVALID" });
    });

    it("creates the selected athletes the app does not know, once", async () => {
      const w = await start();
      const lina = { name: `Lina ${w.tag}`, gender: "F" as const, slug: `picks-lina-${w.tag}` };
      const create = (slug: string) =>
        w.admin.createAthletes([{ ...lina, slug: slug.toLowerCase().replace("é", "e") }]);
      await create(lina.slug);
      expect((await w.admin.find(w.openSlug))?.french.map((a) => a.name)).toContain(lina.name);
      await expect(create(lina.slug)).rejects.toMatchObject({
        code: "NATIONAL_SELECTION_ATHLETE_EXISTS",
      });
      await expect(create("Pas un slug")).rejects.toMatchObject({
        code: "NATIONAL_SELECTION_ATHLETE_INVALID",
      });
    });

    it("keeps the real selection to the admins", async () => {
      const w = await start();
      const notAdmin = { code: "NOT_ADMIN" };
      await expect(w.notAdmin.find(w.openSlug)).rejects.toMatchObject(notAdmin);
      await expect(
        w.notAdmin.publish(w.openSlug, {
          announcedOn: "2027-08-02",
          nextOn: null,
          selected: [],
          greatAbsent: null,
        }),
      ).rejects.toMatchObject(notAdmin);
      await expect(
        w.notAdmin.createAthletes([{ name: "Lina Neuve", gender: "F", slug: "lina-neuve" }]),
      ).rejects.toMatchObject(notAdmin);
    });
  });
}
