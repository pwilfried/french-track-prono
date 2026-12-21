import { describe, expect, it } from "vitest";

import {
  isSureWorldAthleticsMatch,
  readWorldAthleticsPage,
  worldAthleticsDiscipline,
  worldAthleticsIdOf,
  worldAthleticsIdsOf,
} from "./world-athletics";
import { WORLD_ATHLETICS_PAGE } from "./world-athletics-page.fixture";

/** A page in the same shape, built from rows: one data chunk. */
function page(rows: {
  pb?: unknown[];
  sb?: unknown[];
  season?: string | null;
  identity?: unknown;
}) {
  const table = (title: string, tableRows: unknown[], season: string | null) => [
    "$",
    "$L40",
    null,
    { rows: tableRows, labels: { cmsTitle: title }, selectedSeason: season ?? "$undefined" },
  ];
  const identity = rows.identity ?? {
    athlete_id: "14000002",
    athlete_name: "Jean INVENTÉ",
    athlete_country: "BEL",
    athlete_disciplines: "Pole vault",
  };
  const data = [
    `1:${JSON.stringify(["$", "$L51", null, { eventType: "view_athlete", properties: identity }])}`,
    `2:${JSON.stringify(table("Personal bests", rows.pb ?? [], null))}`,
    `3:${JSON.stringify(table("Seasons' bests", rows.sb ?? [], rows.season === undefined ? "2026" : rows.season))}`,
  ].join("\n");
  return `<script>self.__next_f.push([1,${JSON.stringify(data)}])</script>`;
}

const row = (discipline: string, result: string, environment: string, dateIso = "2026-05-01") => ({
  discipline,
  result,
  environment,
  dateIso,
  competitionName: "Meeting Inventé",
  venueDisplayName: "Stade, Nulleville (BEL)",
  notLegal: false,
});

describe("readWorldAthleticsPage", () => {
  it("reads the identity, every discipline and the PB and SB of a recorded page", () => {
    const read = readWorldAthleticsPage(WORLD_ATHLETICS_PAGE);
    expect(read).toMatchObject({
      id: "14000001",
      name: "Inès FICTIVE",
      countryCode: "FRA",
      season: 2026,
    });
    expect(read?.disciplines).toEqual(["100 m", "60 m", "200 m"]);
    expect(read?.personalBests).toEqual([
      {
        discipline: "60 m",
        surface: "indoor",
        mark: "7.08",
        value: 7.08,
        date: "2026-02-14",
        meeting: "Invented Indoor Meeting, Hall Imaginaire, Nulleville (FRA)",
      },
      {
        discipline: "100 m",
        surface: "outdoor",
        mark: "11.02",
        value: 11.02,
        date: "2025-07-05",
        meeting: "Invented Grand Prix, Stade Fictif, Nulleville (FRA)",
      },
      {
        discipline: "200 m",
        surface: "outdoor",
        mark: "22.7",
        value: 22.7,
        date: "2024-05-20",
        meeting: "Invented Hand-timed Meeting, Piste Manuelle, Nulleville (FRA)",
      },
      {
        discipline: "200 m",
        surface: "indoor",
        mark: "23.10",
        value: 23.1,
        date: "2026-02-28",
        meeting: "Invented Indoor Championships, Hall Imaginaire, Nulleville (FRA)",
      },
    ]);
    expect(read?.seasonBests.map((m) => [m.discipline, m.surface, m.mark])).toEqual([
      ["60 m", "indoor", "7.08"],
      ["100 m", "outdoor", "11.21"],
    ]);
  });

  it("leaves out a wind-aided mark and a relay", () => {
    const read = readWorldAthleticsPage(WORLD_ATHLETICS_PAGE);
    expect(read?.personalBests.map((m) => m.mark)).not.toContain("10.98");
    expect(read?.personalBests.map((m) => m.discipline)).not.toContain("Relais 4x100 m");
  });

  it("keeps an indoor PB apart from the outdoor one of the same discipline", () => {
    const read = readWorldAthleticsPage(
      page({
        pb: [
          row("Men's Pole vault", "6.01", "indoor", "2026-03-01"),
          row("Men's Pole vault", "5.95", "outdoor", "2025-08-01"),
        ],
      }),
    );
    expect(read?.personalBests.map((m) => [m.surface, m.mark])).toEqual([
      ["indoor", "6.01"],
      ["outdoor", "5.95"],
    ]);
  });

  it("gives no SB when the athlete has no season best", () => {
    const read = readWorldAthleticsPage(
      page({
        pb: [row("Men's Pole vault", "5.80", "outdoor", "2024-07-01")],
        sb: [],
        season: null,
      }),
    );
    expect(read?.season).toBeNull();
    expect(read?.seasonBests).toEqual([]);
  });

  it("reads minutes, hours and points", () => {
    const read = readWorldAthleticsPage(
      page({
        pb: [
          row("Men's 1500 metres", "3:31.2", "outdoor"),
          row("Men's Marathon", "2:05:59", "outdoor"),
          row("Men's Decathlon", "8,409", "outdoor"),
          row("Men's 10,000 metres", "27:01.88", "outdoor"),
        ],
      }),
    );
    expect(read?.personalBests.map((m) => [m.discipline, m.mark, m.value])).toEqual([
      ["1500 m", "3:31.20", 211.2],
      ["Marathon", "2:05:59.00", 7559],
      ["Décathlon", "8409", 8409],
      ["10 000 m", "27:01.88", 1621.88],
    ]);
  });

  it("puts an indoor-only discipline indoors when the row does not say, and skips any other", () => {
    const read = readWorldAthleticsPage(
      page({
        pb: [
          row("Men's 60 metres", "6.60", "$undefined"),
          row("Men's 100 metres", "10.40", "$undefined"),
        ],
      }),
    );
    expect(read?.personalBests.map((m) => [m.discipline, m.surface])).toEqual([["60 m", "indoor"]]);
  });

  it("keeps the best of two rows of the same discipline and surface", () => {
    const read = readWorldAthleticsPage(
      page({
        pb: [row("Men's Long jump", "7.80", "outdoor"), row("Men's Long jump", "7.95", "outdoor")],
      }),
    );
    expect(read?.personalBests.map((m) => m.mark)).toEqual(["7.95"]);
  });

  it("drops an SB dated another year than the season shown", () => {
    const read = readWorldAthleticsPage(
      page({ sb: [row("Men's Pole vault", "5.80", "outdoor", "2025-07-01")], season: "2026" }),
    );
    expect(read?.seasonBests).toEqual([]);
  });

  it("answers null for a page without athlete data", () => {
    expect(readWorldAthleticsPage("<html><body>Not found</body></html>")).toBeNull();
    expect(
      readWorldAthleticsPage(
        page({ identity: { athlete_id: "abc", athlete_name: "X", athlete_country: "FRA" } }),
      ),
    ).toBeNull();
  });
});

describe("worldAthleticsDiscipline", () => {
  it("maps the labels of the page to our disciplines, relays aside", () => {
    expect(worldAthleticsDiscipline("Women's 100 metres hurdles")?.name).toBe("100 m haies");
    expect(worldAthleticsDiscipline("Men's 3000 metres steeplechase")?.name).toBe("3000 m steeple");
    expect(worldAthleticsDiscipline("Men's One Mile")?.name).toBe("Mile");
    expect(worldAthleticsDiscipline("Women's 60 metres hurdles")?.name).toBe("60 m haies");
    expect(worldAthleticsDiscipline("Women's 4x400 metres relay")).toBeNull();
  });
});

describe("worldAthleticsIdsOf", () => {
  it("reads the World Athletics ids of a Wikidata item, deprecated ones aside", () => {
    const id = (value: string, rank: "normal" | "deprecated" = "normal") => ({
      rank,
      mainsnak: { snaktype: "value", datavalue: { type: "external-id", value } },
    });
    expect(
      worldAthleticsIdsOf({
        id: "Q1",
        claims: { P1146: [id("296278"), id("14000001"), id("999", "deprecated"), id("x1")] },
      }),
    ).toEqual(["296278", "14000001"]);
    expect(worldAthleticsIdsOf({ id: "Q2" })).toEqual([]);
  });
});

describe("isSureWorldAthleticsMatch", () => {
  const read = { name: "Inès FICTIVE", countryCode: "FRA", disciplines: ["100 m", "60 m"] };

  it("is sure with the same name, country and a discipline in common", () => {
    expect(
      isSureWorldAthleticsMatch(
        { name: "Ines Fictive", countryCode: "FRA", disciplines: ["100 m"] },
        read,
      ),
    ).toBe(true);
    expect(
      isSureWorldAthleticsMatch(
        { name: "Fictive Inès", countryCode: "FRA", disciplines: ["60 m"] },
        read,
      ),
    ).toBe(true);
  });

  it("is not sure when the name, the country or the discipline differs", () => {
    const ours = { name: "Inès Fictive", countryCode: "FRA", disciplines: ["100 m"] };
    expect(isSureWorldAthleticsMatch({ ...ours, name: "Inès Fictive-Autre" }, read)).toBe(false);
    expect(isSureWorldAthleticsMatch({ ...ours, countryCode: "BEL" }, read)).toBe(false);
    expect(isSureWorldAthleticsMatch({ ...ours, disciplines: ["Javelot"] }, read)).toBe(false);
    expect(isSureWorldAthleticsMatch({ ...ours, disciplines: [] }, read)).toBe(false);
  });
});

describe("worldAthleticsIdOf", () => {
  it("reads the page id typed alone", () => {
    expect(worldAthleticsIdOf(" 14000001 ")).toBe("14000001");
  });

  it("reads the page id at the end of the address of a page", () => {
    expect(
      worldAthleticsIdOf("https://worldathletics.org/athletes/france/ines-fictive-14000001"),
    ).toBe("14000001");
    expect(
      worldAthleticsIdOf("https://www.worldathletics.org/en/athletes/_-14000001/bests?x=1"),
    ).toBe("14000001");
  });

  it("refuses anything else", () => {
    expect(worldAthleticsIdOf("")).toBeNull();
    expect(worldAthleticsIdOf("abc")).toBeNull();
    expect(worldAthleticsIdOf("012345")).toBeNull();
    expect(worldAthleticsIdOf("1234567890123")).toBeNull();
    expect(worldAthleticsIdOf("https://example.test/athletes/x-14000001")).toBeNull();
  });
});
