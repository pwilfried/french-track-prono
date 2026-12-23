import { describe, expect, it } from "vitest";

import type { CatalogueAthlete } from "@/domain/manager-catalogue";

import { UseCaseError } from "./errors";
import { browseManagerCatalogue, CATALOGUE_PAGE_SIZE } from "./manager-catalogue";

const athlete = (name: string, sex: "F" | "M" = "F"): CatalogueAthlete => ({
  athleteId: name,
  slug: name,
  name,
  countryCode: "FRA",
  sex,
  discipline: "100 m",
  family: "sprint",
  pb: null,
  sb: null,
  price: 10,
  available: true,
  races: 0,
  scheduled: 0,
});

const noFilter = {
  sex: null,
  family: null,
  discipline: null,
  availableOnly: false,
  participation: null,
  maxPrice: null,
  onlyIds: null,
};

describe("browseManagerCatalogue", () => {
  it("shows the men of the catalogue by name, a page at a time", async () => {
    const men = Array.from({ length: CATALOGUE_PAGE_SIZE + 1 }, (_, i) =>
      athlete(`Athlète ${String(i).padStart(2, "0")}`, "M"),
    );
    const catalogue = { list: async () => [athlete("Alice"), ...men.reverse()] };

    const view = await browseManagerCatalogue({ catalogue }).execute({
      leagueId: "l1",
      query: "",
      filter: { ...noFilter, sex: "M" },
      sort: "name" as const,
      page: 2,
    });

    expect(view.total).toBe(CATALOGUE_PAGE_SIZE + 1);
    expect(view.rows.map((a) => a.name)).toEqual([`Athlète ${CATALOGUE_PAGE_SIZE}`]);
  });

  it("counts the athletes of each family under the other filters, whatever family is chosen", async () => {
    const throwsMan = {
      ...athlete("Lanceur", "M"),
      family: "throws" as const,
      discipline: "Poids",
    };
    const catalogue = { list: async () => [athlete("Alice"), athlete("Bob", "M"), throwsMan] };

    const view = await browseManagerCatalogue({ catalogue }).execute({
      leagueId: "l1",
      query: "",
      filter: { ...noFilter, sex: "M", family: "sprint" },
      sort: "name" as const,
      page: 1,
    });

    expect(view.familyCounts).toEqual({ sprint: 1, distance: 0, field: 1, jumps: 0, throws: 1 });
  });

  it("answers LEAGUE_NOT_FOUND to a player who is not in the league", async () => {
    const catalogue = { list: async () => "not_member" as const };

    await expect(
      browseManagerCatalogue({ catalogue }).execute({
        leagueId: "l1",
        query: "",
        filter: noFilter,
        sort: "name" as const,
        page: 1,
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });
});
