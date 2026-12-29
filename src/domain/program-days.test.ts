import { describe, expect, it } from "vitest";

import { daySummary, groupByDay, openDay, searchEntrants } from "./program-days";

const at = (startsAt: string) => ({ startsAt });

describe("groupByDay", () => {
  it("groups events by Paris date, in time order", () => {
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

  it("puts a 1:30 am event on its true date (#3054)", () => {
    const days = groupByDay([at("2027-03-21T00:30:00Z"), at("2027-03-20T18:00:00Z")]);
    expect(days.map((d) => d.day)).toEqual(["2027-03-20", "2027-03-21"]);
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

describe("daySummary", () => {
  const now = "2027-03-20T12:00:00Z";
  it("counts the started events without a result", () => {
    expect(
      daySummary(
        [
          { startsAt: "2027-03-20T09:00:00Z", finished: false },
          { startsAt: "2027-03-20T10:00:00Z", finished: true },
          { startsAt: "2027-03-20T18:00:00Z", finished: false },
        ],
        now,
      ),
    ).toEqual({ toEnter: 1, allDone: false });
  });
  it("tells a day is done when every event has its result", () => {
    expect(daySummary([{ startsAt: "2027-03-20T09:00:00Z", finished: true }], now)).toEqual({
      toEnter: 0,
      allDone: true,
    });
  });
  it("is not done for a day without events", () => {
    expect(daySummary([], now).allDone).toBe(false);
  });
});

describe("entrants volume", () => {
  const events = Array.from({ length: 38 }, (_, i) => ({
    label: `Epreuve ${i + 1}`,
    startsAt: `2027-03-${String(20 + (i % 3)).padStart(2, "0")}T${String(8 + (i % 10)).padStart(2, "0")}:00:00Z`,
    finished: false,
    entrants: Array.from({ length: 16 }, (_, j) => ({ name: `Athlete ${i}-${j} Nom` })),
  }));

  it("groups and searches 38 events and about 600 entrants quickly", () => {
    const started = performance.now();
    const days = groupByDay(events);
    const found = searchEntrants(events, "athlete 7-3");
    const elapsed = performance.now() - started;
    expect(days.reduce((n, d) => n + d.events.length, 0)).toBe(38);
    expect(events.reduce((n, e) => n + e.entrants.length, 0)).toBe(608);
    expect(found).toHaveLength(1);
    expect(elapsed).toBeLessThan(500);
  });

  it("does not match anything on a very long query", () => {
    expect(searchEntrants(events, "x".repeat(60))).toEqual([]);
  });
});
