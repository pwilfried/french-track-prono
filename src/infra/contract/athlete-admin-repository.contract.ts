import { describe, expect, it } from "vitest";

import type { AthleteAdminRepository } from "@/application/edit-athlete";
import type { RaceLevel } from "@/domain/race-history";

/** An athlete of its own (slug, id) that the test may change, and two sessions. */
export type AthleteAdminWorld = {
  athleteId: string;
  slug: string;
  admin: AthleteAdminRepository;
  player: AthleteAdminRepository;
  /** Leaves a value read by Wikidata for the athlete's PR of a discipline, as the script would. */
  addRecordGap(gap: {
    discipline: string;
    mark: string;
    value: number;
    date: string;
  }): Promise<void>;
  /** Leaves the athlete's SB of a discipline as the import of a start list PDF would (#2921). */
  addStartListSb(record: {
    discipline: string;
    mark: string;
    value: number;
    date: string;
  }): Promise<void>;
  /** The athlete ran a past meeting of this level (#2520). */
  addRace(level: RaceLevel): Promise<void>;
  /** Leaves a page World Athletics proposes for the athlete, as the script would (#1392). */
  proposeWorldAthleticsPage(page: { worldAthleticsId: string; name: string }): Promise<void>;
  /** Keeps another spelling of an athlete of this test, as an import does (#2924). */
  keepVariant(athleteId: string, name: string): Promise<void>;
};

/** Contract of the AthleteAdminRepository port, run against the in-memory fake AND Supabase. */
export function athleteAdminRepositoryContract(
  name: string,
  world: () => Promise<AthleteAdminWorld>,
) {
  describe(`AthleteAdminRepository contract: ${name}`, () => {
    it("lists the athlete and finds nothing for an unknown slug", async () => {
      const w = await world();

      expect((await w.admin.list()).map((a) => a.slug)).toContain(w.slug);
      expect(await w.admin.find("no-such-athlete")).toBeNull();
    });

    it("searches athletes in the database: by name without accents, by filter, with a total and a limit", async () => {
      const w = await world();
      await w.admin.update(w.athleteId, {
        name: "Zéphyrine Quérel",
        countryCode: "FRA",
        gender: "F",
      });
      await w.admin.setDiscipline(w.athleteId, "100 m", true);

      const byName = await w.admin.search({ query: "QUEREL", limit: 10 });
      expect(byName.items.map((a) => a.slug)).toContain(w.slug);
      expect(byName.total).toBe(byName.items.length);

      const filtered = await w.admin.search({
        query: "zephyrine",
        discipline: "100 m",
        gender: "F",
        country: "fra",
        limit: 10,
      });
      expect(filtered.items.map((a) => a.slug)).toEqual([w.slug]);
      expect(filtered.items[0]).toMatchObject({ mainDiscipline: "100 m", disciplines: ["100 m"] });

      expect((await w.admin.search({ query: "zephyrine", gender: "M", limit: 10 })).total).toBe(0);
      const capped = await w.admin.search({ query: "", limit: 1 });
      expect(capped.items).toHaveLength(1);
      expect(capped.total).toBeGreaterThanOrEqual(1);
    });

    it("lists the countries of the athletes, each once", async () => {
      const w = await world();

      await w.admin.update(w.athleteId, { name: "Pays Test", countryCode: "FRA", gender: "F" });

      const countries = await w.admin.countries();

      expect(countries).toContain("FRA");
      expect(new Set(countries).size).toBe(countries.length);
    });

    it("leaves a mark of a start list PDF as it was when it is saved unchanged without a date", async () => {
      const w = await world();
      const sb = { discipline: "400 m", mark: "47.10", value: 47.1 } as const;
      await w.addStartListSb({ ...sb, date: "2026-06-01" });

      expect(await w.admin.setRecord(w.athleteId, { ...sb, kind: "sb", date: null })).toBe("saved");

      const file = await w.admin.find(w.slug);
      expect(file?.records.find((r) => r.discipline === "400 m")).toMatchObject({
        mark: "47.10",
        date: "2026-06-01",
        source: "start_list",
      });
    });

    it("lets an admin edit the athlete, a main discipline, a PR and an SB, and remove the SB", async () => {
      const w = await world();

      expect(
        await w.admin.update(w.athleteId, { name: "Nouveau Nom", countryCode: "FRA", gender: "F" }),
      ).toBe("saved");
      expect(await w.admin.setDiscipline(w.athleteId, "200 m", true)).toBe("saved");
      const listed = (await w.admin.list()).find((a) => a.athleteId === w.athleteId);
      expect(listed?.disciplines).toContain("200 m");
      expect(listed?.mainDiscipline).toBe("200 m");
      expect(
        await w.admin.setRecord(w.athleteId, {
          discipline: "200 m",
          kind: "pr",
          mark: "22.10",
          value: 22.1,
          date: "2026-06-01",
        }),
      ).toBe("saved");
      expect(
        await w.admin.setRecord(w.athleteId, {
          discipline: "200 m",
          kind: "sb",
          mark: "22.40",
          value: 22.4,
          date: null,
        }),
      ).toBe("saved");
      expect(
        await w.admin.setRecord(w.athleteId, {
          discipline: "200 m",
          kind: "sb",
          mark: null,
          value: null,
          date: null,
        }),
      ).toBe("saved");

      const file = await w.admin.find(w.slug);
      expect(file).toMatchObject({ name: "Nouveau Nom", countryCode: "FRA" });
      expect(file?.disciplines).toContainEqual({ discipline: "200 m", isPrimary: true });
      expect(file?.records.filter((r) => r.discipline === "200 m")).toEqual([
        {
          discipline: "200 m",
          kind: "pr",
          mark: "22.10",
          date: "2026-06-01",
          meeting: null,
          source: "admin",
          verified: true,
        },
      ]);

      expect(await w.admin.removeDiscipline(w.athleteId, "200 m")).toBe("saved");
      expect((await w.admin.find(w.slug))?.disciplines.map((d) => d.discipline)).not.toContain(
        "200 m",
      );
    });

    it("lets an admin set and remove the Manager price, not a player", async () => {
      const w = await world();

      expect(await w.player.setPrice(w.athleteId, 12)).toBe("not_admin");
      expect(await w.admin.setPrice(w.athleteId, 12)).toBe("saved");
      expect((await w.admin.find(w.slug))?.managerPrice).toBe(12);
      expect((await w.admin.list()).find((a) => a.athleteId === w.athleteId)?.managerPrice).toBe(
        12,
      );
      expect(await w.admin.setPrice(w.athleteId, null)).toBe("saved");
      expect((await w.admin.find(w.slug))?.managerPrice).toBeNull();
    });

    it("lets an admin apply many Manager prices at once, not a player (#1265)", async () => {
      const w = await world();
      await w.addRace("tour_gold");
      expect(await w.player.applyPrices([{ athleteId: w.athleteId, price: 9 }])).toBe("not_admin");
      expect(await w.admin.applyPrices([{ athleteId: w.athleteId, price: 9 }])).toEqual({
        updated: 1,
        frozen: 0,
      });
      expect((await w.admin.find(w.slug))?.managerPrice).toBe(9);
      expect(await w.admin.applyPrices([{ athleteId: w.athleteId, price: 9 }])).toEqual({
        updated: 0,
        frozen: 0,
      });
    });

    it("prices an athlete in bulk only after a Diamond League, a championship or a Tour Gold (#2520)", async () => {
      const w = await world();
      const prices = [{ athleteId: w.athleteId, price: 9 }];
      await w.addRace("france_elite");
      await w.addRace("other");
      expect(await w.admin.priceEligible()).not.toContain(w.athleteId);
      await expect(w.player.priceEligible()).rejects.toThrow();
      expect(await w.admin.applyPrices(prices)).toEqual({ updated: 0, frozen: 0 });
      expect(await w.admin.applyProposedPrices(prices)).toEqual({ batch: null, applied: 0 });
      expect((await w.admin.find(w.slug))?.managerPrice).toBeNull();

      await w.addRace("diamond_league");
      expect(await w.admin.priceEligible()).toContain(w.athleteId);
      expect(await w.admin.applyProposedPrices(prices)).toMatchObject({ applied: 1 });
      expect((await w.admin.find(w.slug))?.managerPrice).toBe(9);
    });

    it("reads the participation, the pricing season and the frozen athletes for an admin (#1265)", async () => {
      const w = await world();
      const rows = await w.admin.participation(w.athleteId);
      expect(rows.every((r) => r.athleteId === w.athleteId)).toBe(true);
      const season = await w.admin.pricingSeason();
      expect(Number.isInteger(season.currentSeason)).toBe(true);
      expect(season.gamesPlayed).toBeGreaterThanOrEqual(0);
      expect(await w.admin.frozen()).not.toContain(w.athleteId);
      await expect(w.player.frozen()).rejects.toThrow();
    });

    it("reads what prices every athlete in bulk, the same as their file, for an admin only (#2653)", async () => {
      const w = await world();
      await w.admin.setDiscipline(w.athleteId, "100 m", true);
      await w.admin.setDiscipline(w.athleteId, "200 m", false);
      await w.admin.setPrice(w.athleteId, 12);
      await w.admin.setManagerProfile(w.athleteId, { condition: "doubtful" });
      const pr = { discipline: "100 m", kind: "pr", mark: "10.95", date: "2026-06-01" } as const;
      const sb = { discipline: "100 m", kind: "sb", mark: "11.02", date: null } as const;
      await w.admin.setRecord(w.athleteId, { ...pr, value: 10.95 });
      await w.admin.setRecord(w.athleteId, { ...sb, value: 11.02 });

      const read = (await w.admin.pricingFiles()).filter((a) => a.athleteId === w.athleteId);

      const { name, countryCode, gender } = (await w.admin.find(w.slug))!;
      expect(read).toEqual([
        {
          athleteId: w.athleteId,
          slug: w.slug,
          name,
          countryCode,
          gender,
          managerPrice: 12,
          condition: "doubtful",
          disciplines: expect.arrayContaining([
            { discipline: "100 m", isPrimary: true },
            { discipline: "200 m", isPrimary: false },
          ]),
          records: expect.arrayContaining([pr, sb]),
        },
      ]);
      expect(read[0]!.disciplines).toHaveLength(2);
      expect(read[0]!.records).toHaveLength(2);
      expect(await w.player.pricingFiles()).toEqual([]);
    });

    it("lets an admin set the condition, not a player", async () => {
      const w = await world();

      expect(await w.admin.find(w.slug)).toMatchObject({ condition: "fit" });
      const profile = { condition: "doubtful" } as const;
      expect(await w.player.setManagerProfile(w.athleteId, profile)).toBe("not_admin");
      expect(await w.admin.setManagerProfile(w.athleteId, profile)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject(profile);
    });

    it("lets an admin link an athlete to Wikidata, undo it and mark them absent, not a player", async () => {
      const w = await world();
      const item = `Q${900000000 + Math.floor(Math.random() * 99999999)}`;

      expect(await w.player.linkWikidata(w.athleteId, item)).toBe("not_admin");
      expect(await w.player.unlinkWikidata(w.athleteId)).toBe("not_admin");
      expect(await w.player.markAbsentFromWikidata(w.athleteId)).toBe("not_admin");
      expect(await w.admin.find(w.slug)).toMatchObject({
        wikidataStatus: "unknown",
        wikidataId: null,
        worldAthleticsStatus: "unknown",
        worldAthleticsId: null,
        suggestedDisciplines: [],
      });

      expect(await w.admin.linkWikidata(w.athleteId, item)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({
        wikidataStatus: "linked",
        wikidataId: item,
      });
      expect(await w.admin.unlinkWikidata(w.athleteId)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({
        wikidataStatus: "unknown",
        wikidataId: null,
        worldAthleticsStatus: "unknown",
        worldAthleticsId: null,
      });
      expect(await w.admin.markAbsentFromWikidata(w.athleteId)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({ wikidataStatus: "absent" });
      expect((await w.admin.listToReview()).map((a) => a.athleteId)).not.toContain(w.athleteId);
    });

    it("lets an admin link an athlete to World Athletics, undo it and mark them absent, not a player", async () => {
      const w = await world();
      const page = String(900000000000 + Math.floor(Math.random() * 99999999999));
      await w.proposeWorldAthleticsPage({ worldAthleticsId: page, name: "Inventée" });

      expect(await w.player.linkWorldAthletics(w.athleteId, page)).toBe("not_admin");
      expect(await w.player.unlinkWorldAthletics(w.athleteId)).toBe("not_admin");
      expect(await w.player.markAbsentFromWorldAthletics(w.athleteId)).toBe("not_admin");
      expect(await w.admin.find(w.slug)).toMatchObject({ worldAthleticsStatus: "to_review" });
      expect(
        (await w.admin.listWorldAthleticsToReview()).find((a) => a.athleteId === w.athleteId),
      ).toMatchObject({ slug: w.slug, candidates: [{ worldAthleticsId: page, name: "Inventée" }] });

      expect(await w.admin.linkWorldAthletics(w.athleteId, page)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({
        worldAthleticsStatus: "linked",
        worldAthleticsId: page,
      });
      expect((await w.admin.listWorldAthleticsToReview()).map((a) => a.athleteId)).not.toContain(
        w.athleteId,
      );
      expect(await w.admin.unlinkWorldAthletics(w.athleteId)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({
        worldAthleticsStatus: "unknown",
        worldAthleticsId: null,
      });
      expect(await w.admin.markAbsentFromWorldAthletics(w.athleteId)).toBe("saved");
      expect(await w.admin.find(w.slug)).toMatchObject({ worldAthleticsStatus: "absent" });
    });

    it("lets an admin keep, take and undo a gap between a manual PR and Wikidata, not a player (#1319)", async () => {
      const w = await world();
      await w.admin.setRecord(w.athleteId, {
        discipline: "100 m",
        kind: "pr",
        mark: "11.00",
        value: 11,
        date: "2026-06-01",
      });
      await w.addRecordGap({ discipline: "100 m", mark: "10.90", value: 10.9, date: "2026-07-01" });
      const pr = async () =>
        (await w.admin.find(w.slug))?.records.find(
          (r) => r.discipline === "100 m" && r.kind === "pr",
        );
      const open = async () => (await w.admin.openRecordGaps()).filter((g) => g.slug === w.slug);
      const which = { discipline: "100 m", kind: "pr" } as const;

      expect(await w.player.recordGaps(w.athleteId)).toEqual([]);
      expect(await w.player.settleRecordGap(w.athleteId, which, "keep")).toBe("not_admin");
      expect(await open()).toMatchObject([
        { discipline: "100 m", kind: "pr", mark: "10.90", source: "wikidata", settled: null },
      ]);
      expect(await pr()).toMatchObject({ mark: "11.00", verified: true, source: "admin" });

      expect(await w.admin.settleRecordGap(w.athleteId, which, "keep")).toBe("saved");
      expect(await w.admin.settleRecordGap(w.athleteId, which, "keep")).toBe("unknown");
      expect(await open()).toEqual([]);
      expect(await w.admin.recordGaps(w.athleteId)).toMatchObject([{ settled: "kept" }]);

      expect(await w.admin.settleRecordGap(w.athleteId, which, "reopen")).toBe("saved");
      expect(await w.admin.settleRecordGap(w.athleteId, which, "take")).toBe("saved");
      expect(await pr()).toMatchObject({
        mark: "10.90",
        date: "2026-07-01",
        verified: false,
        source: "wikidata",
      });

      expect(await w.admin.settleRecordGap(w.athleteId, which, "reopen")).toBe("saved");
      expect(await pr()).toMatchObject({ mark: "11.00", verified: true, source: "admin" });
      expect(await open()).toHaveLength(1);
    });

    it("lets an admin remove a spelling linked by mistake, not a player (#3344)", async () => {
      const w = await world();
      expect((await w.admin.find(w.slug))?.variants).toBeUndefined();
      await w.keepVariant(w.athleteId, "Une Erreur");
      await w.keepVariant(w.athleteId, "Inventee");
      expect((await w.admin.find(w.slug))?.variants).toEqual(["Inventee", "Une Erreur"]);

      expect(await w.player.removeVariant(w.athleteId, "Une Erreur")).toBe("not_admin");
      expect((await w.admin.find(w.slug))?.variants).toHaveLength(2);
      expect(await w.admin.removeVariant(w.athleteId, "Une Erreur")).toBe("saved");
      expect((await w.admin.find(w.slug))?.variants).toEqual(["Inventee"]);
      expect(await w.admin.removeVariant(w.athleteId, "Une Erreur")).toBe("saved");
      expect(await w.admin.removeVariant(w.athleteId, "Inventee")).toBe("saved");
      expect((await w.admin.find(w.slug))?.variants).toBeUndefined();
    });

    it("refuses to link an item already linked to another athlete", async () => {
      const w = await world();
      const item = `Q${900000000 + Math.floor(Math.random() * 99999999)}`;
      const other = await w.admin.create({
        name: "Inventée Ter",
        countryCode: "FRA",
        gender: "F",
        slug: `${w.slug}-ter`,
      });
      if (other === "not_admin") throw new Error("the admin cannot create an athlete");

      expect(await w.admin.linkWikidata(w.athleteId, item)).toBe("saved");
      expect(await w.admin.linkWikidata(other.athleteId, item)).toBe("taken");
    });

    it("refuses every write from a player", async () => {
      const w = await world();

      expect(
        await w.player.update(w.athleteId, { name: "X", countryCode: "FRA", gender: "F" }),
      ).toBe("not_admin");
      expect(await w.player.setDiscipline(w.athleteId, "200 m", true)).toBe("not_admin");
      expect(await w.player.removeDiscipline(w.athleteId, "200 m")).toBe("not_admin");
      expect(
        await w.player.setRecord(w.athleteId, {
          discipline: "200 m",
          kind: "pr",
          mark: "1",
          value: 1,
          date: null,
        }),
      ).toBe("not_admin");
    });

    it("lets an admin create an athlete with a free slug, and refuses a player", async () => {
      const w = await world();
      const fields = {
        name: "Inventée Bis",
        countryCode: "FRA",
        gender: "F" as const,
        slug: w.slug,
      };

      expect(await w.player.create(fields)).toBe("not_admin");
      const created = await w.admin.create(fields);

      expect(created).not.toBe("not_admin");
      const { slug } = created as { slug: string };
      expect(slug).not.toBe(w.slug);
      expect(await w.admin.find(slug)).toMatchObject({
        name: "Inventée Bis",
        countryCode: "FRA",
        gender: "F",
      });
    });

    it("lets an admin import athletes with their disciplines and marks, not a player", async () => {
      const w = await world();
      const slug = `importee-${crypto.randomUUID().slice(0, 8)}`;
      const draft = {
        name: "Importée Test",
        countryCode: "FRA",
        gender: "F" as const,
        slug,
        disciplines: [
          { discipline: "100 m", isPrimary: true },
          { discipline: "200 m", isPrimary: false },
        ],
        records: [{ discipline: "100 m", kind: "pr" as const, mark: "11.20", value: 11.2 }],
      };

      expect(await w.player.importMany([draft])).toBe("not_admin");
      expect(await w.admin.importMany([draft])).toBe(1);

      const file = await w.admin.find(slug);
      expect(file).toMatchObject({ name: "Importée Test", countryCode: "FRA", gender: "F" });
      expect(file?.disciplines).toEqual(
        expect.arrayContaining([
          { discipline: "100 m", isPrimary: true },
          { discipline: "200 m", isPrimary: false },
        ]),
      );
      expect(file?.records).toEqual([
        {
          discipline: "100 m",
          kind: "pr",
          mark: "11.20",
          date: null,
          meeting: null,
          source: "admin",
          verified: false,
        },
      ]);
    });

    it("deletes an athlete never used, for an admin only", async () => {
      const w = await world();

      expect(await w.admin.uses(w.athleteId)).toEqual([]);
      expect(await w.player.remove(w.athleteId)).toBe("not_admin");
      expect(await w.admin.remove(w.athleteId)).toBe("saved");
      expect(await w.admin.find(w.slug)).toBeNull();
      expect(await w.admin.remove(w.athleteId)).toBe("unknown");
    });

    it("merges a duplicate into the athlete kept, with its disciplines, records and spellings", async () => {
      const w = await world();
      const created = await w.admin.create({
        name: "Doublon Test",
        countryCode: "USA",
        gender: "F",
        slug: `doublon-${crypto.randomUUID().slice(0, 8)}`,
      });
      const duplicate = created as { athleteId: string; slug: string };
      await w.admin.setDiscipline(duplicate.athleteId, "400 m", true);
      await w.admin.setRecord(duplicate.athleteId, {
        discipline: "400 m",
        kind: "pr",
        mark: "50.10",
        value: 50.1,
        date: null,
      });
      // One more spelling, one known already, and the name of the athlete kept (#3344).
      for (const spelling of ["Doublon Tess", "Inventee", "Inventée"]) {
        await w.keepVariant(duplicate.athleteId, spelling);
      }
      await w.keepVariant(w.athleteId, "Inventee");

      expect(await w.admin.mergeConflicts(duplicate.athleteId, w.athleteId)).toEqual([]);
      expect(await w.player.merge(duplicate.athleteId, w.athleteId)).toBe("not_admin");
      expect(await w.admin.merge(w.athleteId, w.athleteId)).toBe("same");
      expect(await w.admin.merge(duplicate.athleteId, w.athleteId)).toEqual({ slug: w.slug });

      expect(await w.admin.find(duplicate.slug)).toBeNull();
      const kept = await w.admin.find(w.slug);
      expect(kept?.disciplines.map((d) => d.discipline)).toContain("400 m");
      expect(kept?.variants).toEqual(["Doublon Tess", "Inventee"]);
      expect(kept?.records).toContainEqual({
        discipline: "400 m",
        kind: "pr",
        mark: "50.10",
        date: null,
        meeting: null,
        source: "admin",
        verified: true,
      });
      expect(await w.admin.merge(duplicate.athleteId, w.athleteId)).toBe("unknown");
    });
  });
}
