import { describe, expect, it } from "vitest";

import type { DisciplineRepository } from "@/application/disciplines";
import { firstChronoMargin } from "@/domain/discipline-rules";

/** A discipline this test may change (reset after), an admin session and a player session. */
export type DisciplineWorld = {
  admin: DisciplineRepository;
  player: DisciplineRepository;
  /** Puts the rules of the disciplines back as they were. */
  restore: () => Promise<void>;
};

/** Contract of the DisciplineRepository port, run against the in-memory fake AND Supabase. */
export function disciplineRepositoryContract(name: string, world: () => Promise<DisciplineWorld>) {
  describe(`DisciplineRepository contract: ${name}`, () => {
    it("lists the 100 m as a race on time with a positive tolerance, and the high jump the other way", async () => {
      const w = await world();
      const list = await w.player.list();

      expect(list.find((d) => d.name === "100 m")).toMatchObject({
        unit: "time",
        lowerIsBetter: true,
      });
      expect(list.find((d) => d.name === "Saut en hauteur")).toMatchObject({
        unit: "distance",
        lowerIsBetter: false,
      });
      expect(list.every((d) => d.tolerance > 0 && d.chronoMargin > 0)).toBe(true);
    });

    it("lets an admin change the rules of a discipline or of its family, refuses a player and an unknown one", async () => {
      const w = await world();
      const change = { name: "100 m", tolerance: 0.07, chronoMargin: 0.13, wholeFamily: false };
      const rulesOf = async (name: string) => {
        const { tolerance, chronoMargin } = (await w.player.list()).find((d) => d.name === name)!;
        return { tolerance, chronoMargin };
      };
      const [sprint, jump] = [await rulesOf("200 m"), await rulesOf("Saut en hauteur")];
      const undoable = { undoId: expect.stringMatching(/^[\w-]{36}$/) };
      try {
        expect(await w.player.saveRules(change)).toBe("not_admin");
        expect(await w.admin.saveRules({ ...change, name: "Course en sac" })).toBe("unknown");

        expect(await w.admin.saveRules(change)).toEqual(undoable);
        expect(await rulesOf("100 m")).toEqual({ tolerance: 0.07, chronoMargin: 0.13 });
        expect(await rulesOf("200 m")).toEqual(sprint);

        expect(await w.admin.saveRules({ ...change, wholeFamily: true })).toEqual(undoable);
        expect(await rulesOf("200 m")).toEqual({ tolerance: 0.07, chronoMargin: 0.13 });
        expect(await rulesOf("Saut en hauteur")).toEqual(jump);
      } finally {
        await w.restore();
      }
    });

    it("lets an admin set the plausible marks of one discipline, never of its family (#2379)", async () => {
      const w = await world();
      const change = { name: "100 m", tolerance: 0.05, chronoMargin: 0.1, wholeFamily: true };
      const rangeOf = async (name: string) =>
        (await w.player.list()).find((d) => d.name === name)!.markRange;
      const [before, family] = [await rangeOf("100 m"), await rangeOf("200 m")];
      try {
        await w.admin.saveRules(change);
        expect(await rangeOf("100 m")).toEqual(before);

        await w.admin.saveRules({ ...change, markRange: { min: 9.25, max: 13.5 } });
        expect(await rangeOf("100 m")).toEqual({ min: 9.25, max: 13.5 });
        expect(await rangeOf("200 m")).toEqual(family);
      } finally {
        await w.restore();
      }
    });

    it("gives an admin the figures of every discipline, a player none (#2379)", async () => {
      const w = await world();
      expect(await w.player.figures()).toBe("not_admin");
      const figures = await w.admin.figures();
      if (figures === "not_admin") throw new Error("an admin reads the figures");
      expect(figures.map((f) => f.name)).toEqual(
        expect.arrayContaining((await w.player.list()).map((d) => d.name)),
      );
      const hundred = figures.find((f) => f.name === "100 m")!;
      expect(hundred.used).toBe(true);
      expect(hundred.events).toBeGreaterThan(0);
      expect(hundred.marks!.count).toBeGreaterThan(0);
      expect(hundred.marks!.lowest).toBeLessThan(hundred.marks!.highest);
    });

    it("deletes a discipline nothing uses, keeps the others (#2379)", async () => {
      const w = await world();
      const name = `Test ${crypto.randomUUID().slice(0, 8)}`;
      await w.admin.create({
        name,
        family: "throws",
        unit: "distance",
        lowerIsBetter: false,
        tolerance: 0.1,
        chronoMargin: firstChronoMargin("throws"),
      });
      expect(await w.player.remove(name)).toBe("not_admin");
      expect(await w.admin.remove("100 m")).toBe("in_use");
      expect(await w.admin.remove(name)).toBe("removed");
      expect(await w.admin.remove(name)).toBe("unknown");
      expect((await w.player.list()).map((d) => d.name)).not.toContain(name);
    });

    it("lets an admin add a discipline once, and refuses a player", async () => {
      const w = await world();
      const name = `Test ${crypto.randomUUID().slice(0, 8)}`;
      const discipline = {
        name,
        family: "hurdles" as const,
        unit: "time" as const,
        lowerIsBetter: true,
        tolerance: 0.05,
        // The database gives the margin of the family itself.
        chronoMargin: firstChronoMargin("hurdles"),
      };
      expect(await w.player.create(discipline)).toBe("not_admin");
      expect(await w.admin.create(discipline)).toBe("created");
      expect(await w.admin.create({ ...discipline, name: name.toUpperCase() })).toBe("exists");
      expect((await w.player.list()).find((d) => d.name === name)).toMatchObject(discipline);
    });
  });
}
