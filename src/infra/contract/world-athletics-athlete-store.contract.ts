import { describe, expect, it } from "vitest";

import type {
  WorldAthleticsAthleteStore,
  WorldAthleticsRecord,
} from "@/application/world-athletics-update";

/**
 * Athletes of the contract, made by each set-up:
 *   - unknownId: not linked, no record;
 *   - linkedId: linked to `linkedPage`, main discipline 100 m, with outdoor PRs: 100 m 10.30
 *     verified (typed by the admin), 200 m 20.90 from Wikidata, 400 m 45.00 from our results.
 */
export type WorldAthleticsStoreFixture = {
  store: WorldAthleticsAthleteStore;
  unknownId: string;
  linkedId: string;
  linkedPage: string;
  /** The records of an athlete, "discipline|kind|surface|mark|source", sorted. */
  records(athleteId: string): Promise<string[]>;
  /** The gaps of an athlete, "discipline|kind|surface|mark", sorted. */
  gaps(athleteId: string): Promise<string[]>;
};

const record = (
  discipline: string,
  kind: "pr" | "sb",
  surface: "outdoor" | "indoor",
  mark: string,
): WorldAthleticsRecord => ({
  discipline,
  kind,
  surface,
  mark,
  value: Number(mark),
  date: "2026-06-21",
  meeting: "Meeting Inventé, Stade, Nulleville (FRA)",
});

/** Contract of the WorldAthleticsAthleteStore port (#1392), run against the fake AND Supabase. */
export function worldAthleticsAthleteStoreContract(
  name: string,
  setUp: () => Promise<WorldAthleticsStoreFixture>,
) {
  describe(`WorldAthleticsAthleteStore contract: ${name}`, () => {
    it("lists the athletes with their link, their Wikidata item and their disciplines", async () => {
      const f = await setUp();
      const byId = new Map((await f.store.listAthletes()).map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)).toMatchObject({ status: "unknown", worldAthleticsId: null });
      expect(byId.get(f.linkedId)).toMatchObject({
        status: "linked",
        worldAthleticsId: f.linkedPage,
        disciplines: ["100 m"],
        countryCode: "FRA",
      });
    });

    it("links an athlete not linked yet, never twice nor to a page another athlete has", async () => {
      const f = await setUp();
      expect(await f.store.saveLink(f.unknownId, f.linkedPage)).toBe(false);
      const page = String(9_000_000_000 + Math.floor(Math.random() * 999_999_999));
      expect(await f.store.saveLink(f.linkedId, page)).toBe(false);
      expect(await f.store.saveLink(f.unknownId, page)).toBe(true);
      const byId = new Map((await f.store.listAthletes()).map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)).toMatchObject({ status: "linked", worldAthleticsId: page });
    });

    it("sends an athlete not linked to the admin, never a linked one", async () => {
      const f = await setUp();
      const candidate = { worldAthleticsId: "14000003", name: "Inès FICTIVE", countryCode: "FRA" };
      expect(await f.store.saveCandidates(f.linkedId, [candidate])).toBe(false);
      expect(await f.store.saveCandidates(f.unknownId, [candidate])).toBe(true);
      const byId = new Map((await f.store.listAthletes()).map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)?.status).toBe("to_review");
    });

    it("writes the PB and SB of each surface apart, over Wikidata, never over a manual record", async () => {
      const f = await setUp();
      const save = (r: WorldAthleticsRecord) => f.store.saveRecord(f.linkedId, f.linkedPage, r);
      expect(await save(record("200 m", "pr", "outdoor", "20.80"))).toBe(true);
      expect(await save(record("200 m", "pr", "indoor", "20.95"))).toBe(true);
      expect(await save(record("200 m", "sb", "outdoor", "21.10"))).toBe(true);
      expect(await save(record("100 m", "pr", "outdoor", "10.20"))).toBe(false);
      expect(await f.records(f.linkedId)).toEqual([
        "100 m|pr|outdoor|10.30|admin",
        "200 m|pr|indoor|20.95|world_athletics",
        "200 m|pr|outdoor|20.80|world_athletics",
        "200 m|sb|outdoor|21.10|world_athletics",
        "400 m|pr|outdoor|45.00|results",
      ]);
      expect(await f.gaps(f.linkedId)).toEqual(["100 m|pr|outdoor|10.20"]);
    });

    it("keeps a better result of ours, and writes nothing on another page or discipline", async () => {
      const f = await setUp();
      expect(
        await f.store.saveRecord(
          f.linkedId,
          f.linkedPage,
          record("400 m", "pr", "outdoor", "45.50"),
        ),
      ).toBe(false);
      expect(
        await f.store.saveRecord(
          f.linkedId,
          f.linkedPage,
          record("400 m", "pr", "outdoor", "44.90"),
        ),
      ).toBe(true);
      expect(
        await f.store.saveRecord(f.linkedId, "14000099", record("800 m", "pr", "outdoor", "105")),
      ).toBe(false);
      expect(
        await f.store.saveRecord(
          f.linkedId,
          f.linkedPage,
          record("Course inconnue", "pr", "outdoor", "1"),
        ),
      ).toBe(false);
      expect(await f.records(f.linkedId)).toContain("400 m|pr|outdoor|44.90|world_athletics");
      expect((await f.records(f.linkedId)).some((r) => r.startsWith("800 m"))).toBe(false);
    });
  });
}
