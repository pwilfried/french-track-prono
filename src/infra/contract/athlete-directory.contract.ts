import { describe, expect, it } from "vitest";

import type { AthleteDirectory, AthleteListQuery } from "@/application/browse-athletes";

const ALL: AthleteListQuery = {
  query: "",
  families: [],
  sex: null,
  france: null,
  level: null,
  regular: false,
  maxPrice: null,
  sort: "price",
  limit: 20,
  offset: 0,
};

/**
 * Contract of the AthleteDirectory port (#1345), run against the in-memory fake AND Supabase.
 * The reader holds at least two athletes with a Manager price, one of them `known` (a slug).
 */
export function athleteDirectoryContract(
  name: string,
  create: () => AthleteDirectory,
  known: string,
) {
  describe(`AthleteDirectory contract: ${name}`, () => {
    it("lists athletes with a price, the most expensive first, and counts them all", async () => {
      const { items, total } = await create().list(ALL);

      expect(items.length).toBeGreaterThanOrEqual(2);
      expect(total).toBeGreaterThanOrEqual(items.length);
      for (const item of items) expect(item.price).toBeGreaterThan(0);
      const prices = items.map((i) => i.price);
      expect(prices).toEqual([...prices].sort((a, b) => b - a));
    });

    it("cuts the list into pages", async () => {
      const directory = create();
      const [first, second] = await Promise.all([
        directory.list({ ...ALL, sort: "name", limit: 1 }),
        directory.list({ ...ALL, sort: "name", limit: 1, offset: 1 }),
      ]);

      expect(first.items).toHaveLength(1);
      expect(second.items).toHaveLength(1);
      expect(second.items[0].athleteId).not.toBe(first.items[0].athleteId);
      // Other test files add athletes to the shared database, so the two totals can differ.
      expect(first.total).toBeGreaterThanOrEqual(2);
      expect(second.total).toBeGreaterThanOrEqual(2);
    });

    it("finds an athlete by a part of their name, and nobody for an unknown one", async () => {
      const directory = create();
      const athlete = (await directory.list({ ...ALL, limit: 100 })).items.find(
        (i) => i.slug === known,
      )!;
      const found = await directory.list({ ...ALL, query: athlete.name.slice(0, 5) });

      expect(found.items.map((i) => i.slug)).toContain(known);
      expect(await directory.list({ ...ALL, query: "zzzz-nobody" })).toEqual({
        items: [],
        total: 0,
      });
    });

    it("keeps the sex asked", async () => {
      const { items } = await create().list({ ...ALL, sex: "F", limit: 100 });

      for (const item of items) expect(item.gender).toBe("F");
    });

    it("gives no participation for an unknown athlete, and a plausible season", async () => {
      const directory = create();

      expect(await directory.participation("00000000-0000-0000-0000-000000000000")).toEqual([]);
      const season = await directory.gameSeason();
      expect(season.currentSeason).toBeGreaterThan(2000);
      expect(season.gamesPlayed).toBeGreaterThanOrEqual(0);
    });
  });
}
