import { describe, expect, it } from "vitest";

import type { CompetitionScope } from "./competition";
import {
  competitionGroups,
  finishedSeasons,
  rankingScopeGroups,
  searchCompetitions,
  searchResults,
  seasonShown,
} from "./competition-search";
import { DEFAULT_CUTOVER } from "./season";

const competition = (
  slug: string,
  startsOn: string,
  scope: CompetitionScope = "international",
  city: string | null = null,
) => ({ slug, name: slug.replace(/-/g, " "), city, scope, startsOn, endsOn: startsOn });

describe("searchCompetitions", () => {
  const list = [
    competition("meeting-de-paris", "2027-06-10", "international", "Paris"),
    competition("championnats-de-france-elite", "2027-07-24", "france", "Angers"),
    competition("golden-gala", "2027-06-04", "international", "Rome"),
  ];

  it("finds a competition by a word of its name, whatever the case and accents", () => {
    expect(searchCompetitions(list, "ÉLITE", "all").map((c) => c.slug)).toEqual([
      "championnats-de-france-elite",
    ]);
  });

  it("finds a competition by its city", () => {
    expect(searchCompetitions(list, "rom", "all").map((c) => c.slug)).toEqual(["golden-gala"]);
  });

  it("keeps the competitions of one kind", () => {
    expect(searchCompetitions(list, "", "france").map((c) => c.slug)).toEqual([
      "championnats-de-france-elite",
    ]);
    expect(searchCompetitions(list, " ", "international")).toHaveLength(2);
  });
});

describe("competitionGroups", () => {
  const list = [
    competition("july", "2027-07-24"),
    competition("june-b", "2027-06-10"),
    competition("mine", "2027-08-01"),
    competition("june-a", "2027-06-04"),
    competition("past-old", "2026-05-01"),
    competition("past-recent", "2026-09-11"),
  ];

  it("puts my leagues' competitions first, then the coming ones by month, then the past ones", () => {
    const groups = competitionGroups(list, ["mine", "past-recent"], "2027-01-01");

    expect(groups.map((g) => [g.kind, g.month, g.competitions.map((c) => c.slug)])).toEqual([
      ["mine", null, ["mine"]],
      ["month", "2027-06", ["june-a", "june-b"]],
      ["month", "2027-07", ["july"]],
      ["past", null, ["past-recent", "past-old"]],
    ]);
  });

  it("has no empty group", () => {
    expect(competitionGroups([competition("a", "2027-06-04")], [], "2027-01-01")).toEqual([
      { kind: "month", month: "2027-06", competitions: [competition("a", "2027-06-04")] },
    ]);
  });
});

describe("rankingScopeGroups", () => {
  const span = (slug: string, startsOn: string, endsOn: string) => ({
    ...competition(slug, startsOn),
    endsOn,
  });
  const list = [
    span("coming", "2027-02-01", "2027-02-02"),
    span("live", "2027-01-09", "2027-01-11"),
    span("old", "2026-09-11", "2026-09-13"),
    span("recent", "2026-12-01", "2026-12-02"),
  ];

  it("lists the competitions in progress, then the finished ones the latest first, never the coming ones", () => {
    expect(rankingScopeGroups(list, "", "2027-01-10")).toEqual({
      live: [list[1]],
      past: [list[3], list[2]],
    });
  });

  it("keeps the competitions matching the search", () => {
    expect(rankingScopeGroups(list, "rec", "2027-01-10")).toEqual({ live: [], past: [list[3]] });
  });
});

describe("finished competitions by season (#2046)", () => {
  const list = [
    competition("old", "2025-02-13"),
    competition("last", "2026-02-19"),
    competition("last-b", "2026-05-02"),
    competition("autumn", "2026-10-05"),
    competition("coming", "2027-02-12"),
  ];
  const today = "2026-12-01";

  it("offers the seasons of the finished competitions, the newest first", () => {
    expect(finishedSeasons(list, today, DEFAULT_CUTOVER)).toEqual([2027, 2026, 2025]);
  });

  it("shows the preferred season when it has finished competitions, else the newest", () => {
    expect(seasonShown([2027, 2026], 2026)).toBe(2026);
    expect(seasonShown([2026, 2025], 2027)).toBe(2026);
    expect(seasonShown([], 2027)).toBeNull();
  });

  it("keeps the coming competitions and only the finished ones of the season", () => {
    const groups = competitionGroups(list, [], today, {
      season: 2026,
      cutover: DEFAULT_CUTOVER,
      limit: 10,
    });
    expect(groups.map((g) => [g.kind, g.competitions.map((c) => c.slug)])).toEqual([
      ["month", ["coming"]],
      ["past", ["last-b", "last"]],
    ]);
  });

  it("cuts the finished ones at the limit and counts the rest", () => {
    const [past] = competitionGroups(list, [], today, {
      season: 2026,
      cutover: DEFAULT_CUTOVER,
      limit: 1,
    }).slice(-1);
    expect(past).toMatchObject({ kind: "past", hidden: 1 });
    expect(past!.competitions.map((c) => c.slug)).toEqual(["last-b"]);
  });

  it("searches every season, the latest first, with the season of each result", () => {
    const found = searchResults(
      [...list, competition("meeting-x", "2024-02-13", "international", "Liévin")],
      "",
      "all",
      DEFAULT_CUTOVER,
    );
    expect(found.map((r) => [r.competition.slug, r.season])).toEqual([
      ["coming", 2027],
      ["autumn", 2027],
      ["last-b", 2026],
      ["last", 2026],
      ["old", 2025],
      ["meeting-x", 2024],
    ]);
  });
});
