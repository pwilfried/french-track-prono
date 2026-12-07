import { describe, expect, it } from "vitest";

import { byEvening, pickHits, pickPlaces, scoreHeadline } from "./prediction-history";

const podium = { first: "a", second: "b", third: "c" };

describe("pickHits", () => {
  it("is pending while there is no result", () => {
    expect(pickHits(podium, [])).toEqual(["pending", "pending", "pending"]);
  });

  it("tells exact, misplaced and missed picks apart", () => {
    const results = [
      { athleteId: "a", rank: 1 },
      { athleteId: "c", rank: 2 },
      { athleteId: "x", rank: 3 },
      { athleteId: "b", rank: 4 },
    ];
    expect(pickHits(podium, results)).toEqual(["exact", "missed", "misplaced"]);
  });

  it("counts a shared rank as exact for the slot it matches", () => {
    const results = [
      { athleteId: "a", rank: 1 },
      { athleteId: "b", rank: 2 },
      { athleteId: "c", rank: 2 },
    ];
    expect(pickHits(podium, results)).toEqual(["exact", "exact", "misplaced"]);
  });

  it("never finds « autre athlète »", () => {
    expect(pickHits({ ...podium, first: "other" }, [{ athleteId: "a", rank: 1 }])).toEqual([
      "missed",
      "missed",
      "missed",
    ]);
  });
});

describe("pickPlaces", () => {
  it("gives the official rank of each pick, null when the athlete has none", () => {
    const results = [
      { athleteId: "b", rank: 1 },
      { athleteId: "a", rank: 2 },
      { athleteId: "x", rank: 3 },
    ];
    expect(pickPlaces(podium, results)).toEqual([2, 1, null]);
  });
});

describe("byEvening", () => {
  const line = (id: string, startsAt: string) => ({ id, startsAt });

  it("groups the lines of one competition day, the night after midnight in the evening before", () => {
    const groups = byEvening([
      line("late", "2027-06-25T22:30:00Z"),
      line("evening", "2027-06-25T18:00:00Z"),
      line("next", "2027-06-26T18:00:00Z"),
    ]);
    expect(groups.map((g) => [g.day, g.lines.map((l) => l.id)])).toEqual([
      ["2027-06-25", ["late", "evening"]],
      ["2027-06-26", ["next"]],
    ]);
  });

  it("keeps the order of the lines given, a day returning later making a group of its own", () => {
    const groups = byEvening([
      line("a", "2027-06-25T18:00:00Z"),
      line("b", "2027-06-26T18:00:00Z"),
      line("c", "2027-06-25T19:00:00Z"),
    ]);
    expect(groups.map((g) => g.day)).toEqual(["2027-06-25", "2027-06-26", "2027-06-25"]);
  });
});

describe("scoreHeadline", () => {
  it("says a perfect podium once, whatever else was found", () => {
    expect(
      scoreHeadline([
        { kind: "exact", slot: 1 },
        { kind: "exact", slot: 2 },
        { kind: "exact", slot: 3 },
        { kind: "perfect_podium" },
      ]),
    ).toEqual({ kind: "perfect" });
  });

  it("counts the athletes on the podium and those at their place", () => {
    expect(
      scoreHeadline([
        { kind: "exact", slot: 1 },
        { kind: "on_podium", slot: 2 },
        { kind: "on_podium", slot: 3 },
        { kind: "flair" },
      ]),
    ).toEqual({ kind: "podium", onPodium: 3, exact: 1 });
  });

  it("says nobody was on the podium", () => {
    expect(scoreHeadline([])).toEqual({ kind: "none" });
  });
});
