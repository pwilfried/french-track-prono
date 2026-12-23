import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { browseAthletes, getAthleteSeasons } from "@/application/browse-athletes";
import { NO_ATHLETE_FILTER } from "@/domain/athlete-list";

import { athleteDirectoryContract } from "./contract/athlete-directory.contract";
import { sql } from "./contract/database";
import { createInMemoryAthleteDirectory, createSupabaseAthleteDirectory } from "./index";

const athlete = (slug: string, name: string, price: number, gender: "F" | "M" = "F") => ({
  athleteId: slug,
  slug,
  name,
  countryCode: "USA",
  gender,
  discipline: "100 m",
  family: "sprint" as const,
  pb: "10.80",
  sb: null,
  price,
});

athleteDirectoryContract(
  "in-memory fake",
  () =>
    createInMemoryAthleteDirectory([
      athlete("sha-carri-richardson", "Sha'Carri Richardson", 30),
      athlete("fictive-runner", "Fictive Runner", 12, "M"),
    ]),
  "sha-carri-richardson",
);

describe("the Athletes view, over the fake", () => {
  it("shows the first 20 athletes and says more match", async () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      athlete(`a-${i}`, `Athlète ${String(i).padStart(2, "0")}`, 30 - i),
    );
    const page = await browseAthletes({
      athletes: createInMemoryAthleteDirectory(many),
    }).execute(NO_ATHLETE_FILTER);

    expect(page.items).toHaveLength(20);
    expect(page.items[0].name).toBe("Athlète 00");
    expect([page.total, page.more, page.season]).toEqual([25, true, 2026]);
  });

  it("keeps those who ran the level chosen and sorts them by their participation in it", async () => {
    const page = await browseAthletes({
      athletes: createInMemoryAthleteDirectory(
        [athlete("a", "Alpha", 30), athlete("b", "Bravo", 10), athlete("c", "Charlie", 20)],
        [
          { athleteId: "a", season: 2026, level: "tour_gold", races: 1, scheduled: 4 },
          { athleteId: "b", season: 2026, level: "tour_gold", races: 3, scheduled: 4 },
          { athleteId: "c", season: 2026, level: "diamond_league", races: 5, scheduled: 5 },
        ],
      ),
    }).execute({ ...NO_ATHLETE_FILTER, level: "tour_gold", sort: "name" });

    expect(page.items.map((i) => [i.name, i.races, i.scheduled])).toEqual([
      ["Bravo", 3, 4],
      ["Alpha", 1, 4],
    ]);
  });

  it("filters the cheap and the regular athletes", async () => {
    const page = await browseAthletes({
      athletes: createInMemoryAthleteDirectory(
        [athlete("a", "Alpha", 30), athlete("b", "Bravo", 10), athlete("c", "Charlie", 8)],
        [
          { athleteId: "b", season: 2026, level: "tour_gold", races: 2, scheduled: 4 },
          { athleteId: "c", season: 2026, level: "tour_gold", races: 1, scheduled: 4 },
        ],
      ),
    }).execute({ ...NO_ATHLETE_FILTER, cheap: true, regular: true });

    expect(page.items.map((i) => i.name)).toEqual(["Bravo"]);
  });

  it("gives the athlete page the current season and the three before it, the reference one from 3 games played", async () => {
    const seasons = await getAthleteSeasons({
      athletes: createInMemoryAthleteDirectory(
        [athlete("a", "Alpha", 30)],
        [
          { athleteId: "a", season: 2026, level: "diamond_league", races: 6, scheduled: 15 },
          { athleteId: "a", season: 2024, level: "diamond_league", races: 1, scheduled: 2 },
          { athleteId: "a", season: 2023, level: "diamond_league", races: 4, scheduled: 4 },
        ],
        { currentSeason: 2027, gamesPlayed: 3 },
      ),
    }).execute({ athleteId: "a" });

    expect(seasons.seasons.map((s) => [s.season, s.rate])).toEqual([
      [2024, 50],
      [2025, null],
      [2026, 40],
      [2027, null],
    ]);
    expect(seasons.referenceSeason).toBe(2027);
  });
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  // The seed prices nobody: two athletes of their own, deleted at the end.
  describe("Supabase athlete directory", () => {
    beforeAll(() => {
      sql(`delete from athletes where slug like 'annuaire-contrat-%'`);
      sql(`insert into athletes (slug, name, country_code, gender, manager_price) values
           ('annuaire-contrat-une', 'Annuaire Contrat Une', 'FRA', 'F', 9001),
           ('annuaire-contrat-deux', 'Annuaire Contrat Deux', 'KEN', 'M', 9000)`);
    });
    afterAll(() => {
      sql(`delete from athletes where slug like 'annuaire-contrat-%'`);
    });

    athleteDirectoryContract(
      "Supabase (local)",
      () => createSupabaseAthleteDirectory(createClient(url, key)),
      "annuaire-contrat-une",
    );
  });
} else {
  describe("Supabase athlete directory", () => {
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
