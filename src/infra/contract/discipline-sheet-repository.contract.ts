import { describe, expect, it } from "vitest";

import type { DisciplineSheetRepository } from "@/application/discipline-sheets";

/** An admin and a player session; `restore` puts the sheet of the 100 m back as it was. */
export type DisciplineSheetWorld = {
  admin: DisciplineSheetRepository;
  player: DisciplineSheetRepository;
  restore: () => Promise<void>;
};

/** Contract of the DisciplineSheetRepository port, run against the in-memory fake AND Supabase. */
export function disciplineSheetRepositoryContract(
  name: string,
  world: () => Promise<DisciplineSheetWorld>,
) {
  describe(`DisciplineSheetRepository contract: ${name}`, () => {
    it("reads the sheet of the 100 m, and nothing for an unknown discipline", async () => {
      const w = await world();
      expect(await w.player.get("100 m")).toMatchObject({ name: "100 m", unit: "time" });
      expect(await w.player.get("Course en sac")).toBeNull();
      expect((await w.player.list()).some((s) => s.name === "100 m")).toBe(true);
    });

    it("lets an admin write the texts and a record, and refuses a player", async () => {
      const w = await world();
      try {
        expect(await w.player.setTexts("100 m", { description: "x", tip: null })).toBe("not_admin");
        expect(
          await w.player.setRecord("100 m", {
            gender: "F",
            scope: "world",
            mark: 9,
            holder: "Personne",
            year: 2026,
          }),
        ).toBe("not_admin");
        expect(await w.admin.setTexts("Course en sac", { description: "x", tip: null })).toBe(
          "unknown",
        );

        expect(
          await w.admin.setTexts("100 m", { description: "Cent mètres.", tip: "Vise le podium." }),
        ).toBe("saved");
        expect(
          await w.admin.setRecord("100 m", {
            gender: "F",
            scope: "world",
            mark: 10.49,
            holder: "Une Recordwoman (USA)",
            year: 1988,
          }),
        ).toBe("saved");
        const sheet = await w.player.get("100 m");
        expect(sheet).toMatchObject({ description: "Cent mètres.", tip: "Vise le podium." });
        expect(sheet?.records).toContainEqual(
          expect.objectContaining({ gender: "F", scope: "world", mark: 10.49, year: 1988 }),
        );

        expect(
          await w.admin.setRecord("100 m", {
            gender: "F",
            scope: "world",
            mark: null,
            holder: "",
            year: 0,
          }),
        ).toBe("saved");
        expect(
          (await w.player.get("100 m"))?.records.some(
            (r) => r.gender === "F" && r.scope === "world",
          ),
        ).toBe(false);
      } finally {
        await w.restore();
      }
    });
  });
}
