import { describe, expect, it } from "vitest";

import { groupByDay, openDay, searchEntrants } from "./program-days";

const at = (startsAt: string) => ({ startsAt });

describe("groupByDay", () => {
  it("groups events by competition day, in time order", () => {
    const days = groupByDay([
      at("2027-03-21T10:00:00Z"),
      at("2027-03-20T15:00:00Z"),
      at("2027-03-20T09:00:00Z"),
    ]);
    expect(days.map((d) => [d.day, d.events.length])).toEqual([
      ["2027-03-20", 2],
      ["2027-03-21", 1],
    ]);
    expect(days[0]!.events.map((e) => e.startsAt)).toEqual([
      "2027-03-20T09:00:00Z",
      "2027-03-20T15:00:00Z",
    ]);
  });

  it("keeps a 1 am event on the evening before", () => {
    const days = groupByDay([at("2027-03-21T00:30:00Z"), at("2027-03-20T18:00:00Z")]);
    expect(days.map((d) => d.day)).toEqual(["2027-03-20"]);
  });

  it("returns nothing for no event", () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe("openDay", () => {
  const days = ["2027-03-20", "2027-03-21", "2027-03-22"];

  it("opens today when it is a day of the programme", () => {
    expect(openDay(days, "2027-03-21")).toBe("2027-03-21");
  });

  it("opens the next day to come when today has no event", () => {
    expect(openDay(days, "2027-03-19")).toBe("2027-03-20");
  });

  it("opens the last day once the programme is over", () => {
    expect(openDay(days, "2027-04-01")).toBe("2027-03-22");
  });

  it("opens nothing for an empty programme", () => {
    expect(openDay([], "2027-03-21")).toBeNull();
  });
});

describe("searchEntrants", () => {
  const events = [
    {
      label: "100 m femmes · Finale",
      entrants: [{ name: "Anaïs Martin" }, { name: "Zoé Durand" }],
    },
    { label: "200 m hommes · Finale", entrants: [{ name: "Luc Petit" }] },
  ];

  it("keeps every event, with everyone, when the search is empty", () => {
    expect(searchEntrants(events, "  ")).toEqual(events);
  });

  it("keeps the athletes whose name matches, ignoring case and accents", () => {
    expect(searchEntrants(events, "anais")).toEqual([
      { label: "100 m femmes · Finale", entrants: [{ name: "Anaïs Martin" }] },
    ]);
  });

  it("keeps a whole event when its name matches", () => {
    expect(searchEntrants(events, "200 M")).toEqual([events[1]]);
  });

  it("finds nothing for an unknown word", () => {
    expect(searchEntrants(events, "xyz")).toEqual([]);
  });
});
