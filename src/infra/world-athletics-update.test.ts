import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import {
  updateFromWorldAthletics,
  WORLD_ATHLETICS_MISSES_IN_A_ROW,
} from "@/application/world-athletics-update";
import type { WikidataEntity } from "@/domain/wikidata-match";
import type { WorldAthleticsMark, WorldAthleticsPage } from "@/domain/world-athletics";

import {
  createInMemoryWikidataSource,
  createInMemoryWorldAthleticsAthleteStore,
  createInMemoryWorldAthleticsSource,
} from "./index";

// #1392: a run over World Athletics, with the three fakes (World Athletics, Wikidata, the store).

const SEASON = 2026;

const item = (id: string, ...worldAthleticsIds: string[]): WikidataEntity => ({
  id,
  claims: {
    P1146: worldAthleticsIds.map((value) => ({
      rank: "normal",
      mainsnak: { snaktype: "value", datavalue: { type: "external-id", value } },
    })),
  },
});

const mark = (
  discipline: string,
  surface: "outdoor" | "indoor",
  value: number,
  date: string,
): WorldAthleticsMark => ({
  discipline,
  surface,
  mark: value.toFixed(2),
  value,
  date,
  meeting: "Meeting Inventé, Stade, Nulleville (FRA)",
});

const page = (overrides: Partial<WorldAthleticsPage> = {}): WorldAthleticsPage => ({
  id: "14000001",
  name: "Inès FICTIVE",
  countryCode: "FRA",
  disciplines: ["100 m", "60 m"],
  personalBests: [
    mark("60 m", "indoor", 7.08, "2026-02-14"),
    mark("100 m", "outdoor", 11.02, "2025-07-05"),
  ],
  season: SEASON,
  seasonBests: [
    mark("60 m", "indoor", 7.08, "2026-02-14"),
    mark("100 m", "outdoor", 11.21, "2026-06-12"),
  ],
  ...overrides,
});

const ines = {
  athleteId: "ines",
  name: "Inès Fictive",
  countryCode: "FRA",
  disciplines: ["100 m"],
  wikidataId: "Q101",
};

function run(options: {
  pages: WorldAthleticsPage[];
  items?: WikidataEntity[];
  athletes: Parameters<typeof createInMemoryWorldAthleticsAthleteStore>[0]["athletes"];
}) {
  const worldAthletics = createInMemoryWorldAthleticsSource(options.pages);
  const wikidata = createInMemoryWikidataSource(options.items ?? []);
  const athletes = createInMemoryWorldAthleticsAthleteStore({ athletes: options.athletes });
  const update = updateFromWorldAthletics({ worldAthletics, wikidata, athletes });
  return { worldAthletics, athletes, execute: () => update.execute({ season: SEASON }) };
}

describe("updateFromWorldAthletics", () => {
  it("links an athlete whose Wikidata item gives a page with the same name, country and discipline, then writes its PB and SB", async () => {
    // Given Inès, not linked, whose Wikidata item gives an old IAAF id and her page
    const given = run({
      pages: [page()],
      items: [item("Q101", "296001", "14000001")],
      athletes: [ines],
    });

    // When the run goes
    const summary = await given.execute();

    // Then she is linked to her page, her PBs and SBs written, indoor and outdoor apart
    expect(summary).toEqual({
      read: 1,
      linked: 1,
      toReview: 0,
      withoutPage: 0,
      notFound: 0,
      recordsWritten: 4,
    });
    expect(given.athletes.athlete("ines")).toMatchObject({
      status: "linked",
      worldAthleticsId: "14000001",
    });
    expect(
      given.athletes
        .records()
        .map((r) => `${r.discipline}|${r.kind}|${r.surface}|${r.mark}|${r.source}`)
        .sort(),
    ).toEqual([
      "100 m|pr|outdoor|11.02|world_athletics",
      "100 m|sb|outdoor|11.21|world_athletics",
      "60 m|pr|indoor|7.08|world_athletics",
      "60 m|sb|indoor|7.08|world_athletics",
    ]);
  });

  it("sends an athlete to the admin when the page found differs, without writing anything", async () => {
    // Given a page whose country is not Inès's
    const given = run({
      pages: [page({ countryCode: "BEL" })],
      items: [item("Q101", "14000001")],
      athletes: [ines],
    });

    const summary = await given.execute();

    // Then the admin chooses: no link, no record
    expect(summary).toMatchObject({ linked: 0, toReview: 1, recordsWritten: 0 });
    expect(given.athletes.athlete("ines")).toMatchObject({
      status: "to_review",
      worldAthleticsId: null,
      candidates: [{ worldAthleticsId: "14000001", name: "Inès FICTIVE", countryCode: "BEL" }],
    });
    expect(given.athletes.records()).toEqual([]);
  });

  it("sends an athlete to the admin when the page is already another athlete's", async () => {
    const given = run({
      pages: [page()],
      items: [item("Q101", "14000001")],
      athletes: [
        ines,
        {
          athleteId: "twin",
          name: "Inès Fictive",
          countryCode: "FRA",
          status: "linked",
          worldAthleticsId: "14000001",
        },
      ],
    });

    const summary = await given.execute();

    expect(summary).toMatchObject({ linked: 0, toReview: 1 });
    expect(given.athletes.athlete("ines").status).toBe("to_review");
  });

  it("never reads an athlete the admin marked absent from World Athletics", async () => {
    // Given Inès, marked absent by the admin, whose Wikidata item still names a page
    const given = run({
      pages: [page()],
      items: [item("Q101", "14000001")],
      athletes: [{ ...ines, status: "absent" }],
    });

    const summary = await given.execute();

    // Then her page is not read, and she stays absent
    expect(given.worldAthletics.reads()).toEqual([]);
    expect(summary).toMatchObject({ read: 0, linked: 0, toReview: 0, withoutPage: 0 });
    expect(given.athletes.athlete("ines").status).toBe("absent");
  });

  it("reads a linked athlete again, and writes no SB of a season that is not the current one", async () => {
    // Given Inès, linked, whose page shows her 2025 season (none yet in 2026)
    const given = run({
      pages: [page({ season: 2025, seasonBests: [mark("100 m", "outdoor", 11.02, "2025-07-05")] })],
      athletes: [{ ...ines, wikidataId: null, status: "linked", worldAthleticsId: "14000001" }],
    });

    const summary = await given.execute();

    // Then her PBs are written, no SB
    expect(summary).toMatchObject({ read: 1, linked: 0, recordsWritten: 2 });
    expect(given.athletes.records().every((r) => r.kind === "pr")).toBe(true);
  });

  it("counts an athlete with no page to read, and a linked one whose page has no athlete any more", async () => {
    const given = run({
      pages: [],
      items: [item("Q101")],
      athletes: [
        ines,
        {
          athleteId: "gone",
          name: "Partie",
          countryCode: "FRA",
          status: "linked",
          worldAthleticsId: "14000077",
        },
      ],
    });

    const summary = await given.execute();

    expect(summary).toMatchObject({ read: 0, withoutPage: 1, notFound: 1, recordsWritten: 0 });
    expect(given.athletes.athlete("gone")).toMatchObject({
      status: "linked",
      worldAthleticsId: "14000077",
    });
  });

  it("writes the linked athletes before reading Wikidata, so a Wikidata failure keeps them", async () => {
    // Given a linked athlete, and Wikidata down
    const worldAthletics = createInMemoryWorldAthleticsSource([page()]);
    const athletes = createInMemoryWorldAthleticsAthleteStore({
      athletes: [
        { ...ines, wikidataId: null, status: "linked", worldAthleticsId: "14000001" },
        { athleteId: "other", name: "Autre", countryCode: "FRA", wikidataId: "Q102" },
      ],
    });
    const wikidata = {
      search: async () => [],
      getEntities: async () => {
        throw new UseCaseError("WIKIDATA_UNAVAILABLE");
      },
    };

    // When the run goes, then it fails on Wikidata with the linked athlete's marks written
    await expect(
      updateFromWorldAthletics({ worldAthletics, wikidata, athletes }).execute({ season: SEASON }),
    ).rejects.toMatchObject({ code: "WIKIDATA_UNAVAILABLE" });
    expect(athletes.records()).toHaveLength(4);
  });

  it("stops when World Athletics answers no athlete page after page, having erased nothing", async () => {
    // Given linked athletes whose pages all come back without an athlete (the site changed)
    const linked = Array.from({ length: WORLD_ATHLETICS_MISSES_IN_A_ROW + 2 }, (_, n) => ({
      athleteId: `a${n}`,
      name: `Inventé ${n}`,
      countryCode: "FRA",
      status: "linked" as const,
      worldAthleticsId: String(14000100 + n),
    }));
    const given = run({ pages: [], athletes: linked });

    // Then the run stops at the tenth, and every link stays
    await expect(given.execute()).rejects.toMatchObject({ code: "WORLD_ATHLETICS_UNREADABLE" });
    expect(given.worldAthletics.reads()).toHaveLength(WORLD_ATHLETICS_MISSES_IN_A_ROW);
    expect(given.athletes.athlete("a0")).toMatchObject({
      status: "linked",
      worldAthleticsId: "14000100",
    });
  });

  it("tells how many pages it has read, even when it stops in error", async () => {
    // Given two linked athletes, the second page failing
    const pages = createInMemoryWorldAthleticsSource([page()]);
    const worldAthletics = {
      readPage: async (id: string) => {
        if (id !== "14000001") throw new UseCaseError("WORLD_ATHLETICS_UNAVAILABLE");
        return pages.readPage(id);
      },
    };
    const athletes = createInMemoryWorldAthleticsAthleteStore({
      athletes: [
        { ...ines, status: "linked", worldAthleticsId: "14000001" },
        {
          athleteId: "next",
          name: "Suivante",
          countryCode: "FRA",
          status: "linked",
          worldAthleticsId: "14000002",
        },
      ],
    });
    const counts: number[] = [];
    const update = updateFromWorldAthletics({
      worldAthletics,
      wikidata: createInMemoryWikidataSource([]),
      athletes,
    });

    // When the run goes, then it fails having told of the one page read
    await expect(
      update.execute({ season: SEASON, onRead: (read) => counts.push(read) }),
    ).rejects.toMatchObject({ code: "WORLD_ATHLETICS_UNAVAILABLE" });
    expect(counts).toEqual([1]);
  });
});
