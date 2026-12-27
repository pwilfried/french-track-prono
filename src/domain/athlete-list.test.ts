import { describe, expect, it } from "vitest";

import {
  activeFilterCount,
  athleteLevel,
  athleteListHref,
  effectiveSort,
  familiesOf,
  isRare,
  isRegular,
  NO_ATHLETE_FILTER,
  parseAthleteListParams,
  participationBySeason,
  participationRate,
  referenceSeason,
} from "./athlete-list";

describe("athlete list filters in the URL", () => {
  it("reads nothing as the default list, sorted by price", () => {
    expect(parseAthleteListParams({})).toEqual(NO_ATHLETE_FILTER);
    expect(athleteListHref(NO_ATHLETE_FILTER)).toBe("/athletes");
  });

  it("reads every filter and writes the same address back", () => {
    const href =
      "/athletes?q=Lem&famille=guepard&famille=ours&sexe=F&pays=FRA&niveau=tour_gold&plus=regulier&plus=petite-cote&tri=nom&page=3";
    const params = Object.fromEntries(
      [...new URL(href, "https://x.test").searchParams.keys()].map((key) => {
        const all = new URL(href, "https://x.test").searchParams.getAll(key);
        return [key, all.length > 1 ? all : all[0]];
      }),
    );
    const filters = parseAthleteListParams(params);

    expect(filters).toEqual({
      query: "Lem",
      animals: ["guepard", "ours"],
      sex: "F",
      france: true,
      level: "tour_gold",
      regular: true,
      cheap: true,
      sort: "name",
      page: 3,
    });
    expect(athleteListHref(filters)).toBe(href);
  });

  it("drops what it does not know, so an old shared link still opens", () => {
    expect(
      parseAthleteListParams({
        famille: ["licorne", "chat"],
        sexe: "X",
        pays: "KEN",
        niveau: "other",
        tri: "age",
        page: "-2",
        q: ["a", "b"],
      }),
    ).toEqual({ ...NO_ATHLETE_FILTER, animals: ["chat"] });
  });

  it("bounds the search and the page", () => {
    const filters = parseAthleteListParams({ q: `  ${"x".repeat(60)} `, page: "9999" });

    expect(filters.query).toHaveLength(40);
    expect(filters.page).toBe(25);
  });

  it("reads the other countries", () => {
    expect(parseAthleteListParams({ pays: "autres" }).france).toBe(false);
  });

  it("counts the filters on, not the search nor the sort", () => {
    expect(
      activeFilterCount({
        ...NO_ATHLETE_FILTER,
        query: "x",
        sort: "name",
        animals: ["chat", "ours"],
        level: "championship",
        cheap: true,
      }),
    ).toBe(4);
  });

  it("sorts by the participation in the level chosen", () => {
    expect(effectiveSort({ ...NO_ATHLETE_FILTER, sort: "name", level: "diamond_league" })).toBe(
      "participation",
    );
    expect(effectiveSort({ ...NO_ATHLETE_FILTER, sort: "pb" })).toBe("pb");
  });

  it("gives the families of the animals, the hare running middle and long distance", () => {
    expect(familiesOf(["lievre", "renard"])).toEqual(["middle", "long", "combined"]);
    expect(familiesOf([])).toEqual([]);
  });
});

describe("participation", () => {
  it("is races over the classed competitions of the season, in whole per cent", () => {
    expect(participationRate(12, 19)).toBe(63);
    expect(participationRate(0, 4)).toBe(0);
  });

  it("is unknown when the event was never on the programme, and never above 100 %", () => {
    expect(participationRate(0, 0)).toBeNull();
    expect(participationRate(5, 4)).toBe(100);
  });

  it("is regular from 50 % and rare below 25 %", () => {
    expect([isRegular(50), isRegular(49), isRegular(null)]).toEqual([true, false, false]);
    expect([isRare(24), isRare(25), isRare(null)]).toEqual([true, false, false]);
  });

  it("reads the current season from 3 games played, else the last one", () => {
    expect(referenceSeason(2027, 2, 3)).toBe(2026);
    expect(referenceSeason(2027, 3, 3)).toBe(2027);
  });

  it("gives each season a line per level in the page order and the total", () => {
    const view = participationBySeason(
      [
        { season: 2026, level: "tour_gold", races: 3, scheduled: 4 },
        { season: 2026, level: "diamond_league", races: 6, scheduled: 15 },
        { season: 2026, level: "france_elite", races: 0, scheduled: 0 },
        { season: 2027, level: "diamond_league", races: 1, scheduled: 1 },
      ],
      [2025, 2026, 2027],
    );

    expect(view[0]).toEqual({ season: 2025, levels: [], races: 0, scheduled: 0, rate: null });
    expect(view[1].levels.map((l) => [l.level, l.rate])).toEqual([
      ["diamond_league", 40],
      ["tour_gold", 75],
    ]);
    expect([view[1].races, view[1].scheduled, view[1].rate]).toEqual([9, 19, 47]);
    expect(view[2].rate).toBe(100);
  });
});

describe("athlete level", () => {
  const hundred = {
    name: "100 m",
    family: "sprint",
    unit: "time",
    lowerIsBetter: true,
    tolerance: 0.1,
    chronoMargin: 0.1,
    markRange: { min: 9, max: 14 },
  } as const;

  it("reads the World Athletics points of the personal best", () => {
    expect(athleteLevel({ sex: "M", discipline: hundred, pb: "9.79" })).toBe("top");
    expect(athleteLevel({ sex: "M", discipline: hundred, pb: "10.40" })).toBe("good");
    expect(athleteLevel({ sex: "M", discipline: hundred, pb: "11.50" })).toBe("fair");
  });

  it("is unknown without a mark, a discipline or a sex the tables read", () => {
    expect(athleteLevel({ sex: "M", discipline: hundred, pb: null })).toBe("unknown");
    expect(athleteLevel({ sex: "F", discipline: null, pb: "11.00" })).toBe("unknown");
    expect(athleteLevel({ sex: "X", discipline: hundred, pb: "10.00" })).toBe("unknown");
  });
});
