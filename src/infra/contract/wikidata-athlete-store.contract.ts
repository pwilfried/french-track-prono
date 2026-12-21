import { describe, expect, it } from "vitest";

import type { WikidataAthleteStore } from "@/application/wikidata-update";

/** Athletes of the contract, made by each set-up: one per state, and a verified 100 m PR. */
export type WikidataStoreFixture = {
  store: WikidataAthleteStore;
  /** Unknown, no record. */
  unknownId: string;
  /** Marked absent by the admin. */
  absentId: string;
  /**
   * Linked to `linkedItem`, with an unverified 200 m PR, a verified 100 m PR and a 400 m PR read
   * on World Athletics.
   */
  linkedId: string;
  linkedItem: string;
};

const record = (discipline: string, mark: string, value: number) => ({
  discipline,
  mark,
  value,
  date: "2025-06-21",
  meeting: "Paris",
});

/** Contract of the WikidataAthleteStore port (#1193), run against the fake AND Supabase. */
export function wikidataAthleteStoreContract(
  name: string,
  setUp: () => Promise<WikidataStoreFixture>,
) {
  describe(`WikidataAthleteStore contract: ${name}`, () => {
    it("lists the athletes with their state and their item", async () => {
      const f = await setUp();
      const all = await f.store.listAthletes();
      const byId = new Map(all.map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)).toMatchObject({ status: "unknown", wikidataId: null });
      expect(byId.get(f.absentId)).toMatchObject({ status: "absent", wikidataId: null });
      expect(byId.get(f.linkedId)).toMatchObject({ status: "linked", wikidataId: f.linkedItem });
    });

    it("saves a link only on an athlete neither linked nor marked absent", async () => {
      const f = await setUp();
      const item = `Q${Date.now()}${Math.floor(Math.random() * 1000)}`;
      expect(await f.store.saveLink(f.unknownId, item)).toBe(true);
      expect(await f.store.saveLink(f.linkedId, `${item}1`)).toBe(false);
      expect(await f.store.saveLink(f.absentId, `${item}2`)).toBe(false);
      const byId = new Map((await f.store.listAthletes()).map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)).toMatchObject({ status: "linked", wikidataId: item });
      expect(byId.get(f.linkedId)?.wikidataId).toBe(f.linkedItem);
      expect(byId.get(f.absentId)?.status).toBe("absent");
    });

    it("sends an unknown athlete to review, never an absent one", async () => {
      const f = await setUp();
      const candidate = {
        wikidataId: "Q1",
        label: "Candidat inventé",
        description: null,
        birthDate: "2000-01-01",
        countryCode: "FRA",
      };
      expect(await f.store.saveCandidates(f.unknownId, [candidate])).toBe(true);
      expect(await f.store.saveCandidates(f.absentId, [candidate])).toBe(false);
      const byId = new Map((await f.store.listAthletes()).map((a) => [a.athleteId, a]));
      expect(byId.get(f.unknownId)?.status).toBe("to_review");
      expect(byId.get(f.absentId)?.status).toBe("absent");
    });

    it("writes identity and records only on the item the athlete is linked to", async () => {
      const f = await setUp();
      const identity = { birthDate: "1999-11-10", wikipediaUrl: "https://fr.wikipedia.org/wiki/X" };
      expect(await f.store.saveIdentity(f.linkedId, f.linkedItem, identity)).toBe(true);
      expect(await f.store.saveIdentity(f.linkedId, "Q1", identity)).toBe(false);
      expect(await f.store.saveRecord(f.linkedId, "Q1", record("200 m", "20.10", 20.1))).toBe(
        false,
      );
    });

    it("replaces an unverified PR, never a verified one", async () => {
      const f = await setUp();
      expect(
        await f.store.saveRecord(f.linkedId, f.linkedItem, record("200 m", "20.10", 20.1)),
      ).toBe(true);
      expect(await f.store.saveRecord(f.linkedId, f.linkedItem, record("100 m", "9.90", 9.9))).toBe(
        false,
      );
    });

    it("never replaces a PR read on World Athletics (#1392)", async () => {
      const f = await setUp();
      expect(
        await f.store.saveRecord(f.linkedId, f.linkedItem, record("400 m", "44.10", 44.1)),
      ).toBe(false);
    });
  });
}
