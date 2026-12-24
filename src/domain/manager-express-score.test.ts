import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { type ExpressScoreLine, expressPlacePoints, expressRanking } from "./manager-express-score";

describe("expressPlacePoints", () => {
  it("gives 10, 7, 5, 3, 2 and 1 points to the first six places", () => {
    expect(
      [1, 2, 3, 4, 5, 6, 7].map((place) => expressPlacePoints({ status: "ok", place })),
    ).toEqual([10, 7, 5, 3, 2, 1, 0]);
  });

  it("gives nothing without a result, nor for a DNS, a DNF or a DQ", () => {
    expect(expressPlacePoints(undefined)).toBe(0);
    expect(expressPlacePoints({ status: "ok", place: null })).toBe(0);
    for (const status of ["dns", "dnf", "dq"] as const)
      expect(expressPlacePoints({ status, place: null })).toBe(0);
  });
});

const line = (pseudo: string, points: number, spent: number): ExpressScoreLine => ({
  userId: pseudo,
  pseudo,
  points,
  spent,
});

describe("expressRanking", () => {
  it("puts the player who spent fewer credits ahead when the points are equal", () => {
    const ranking = expressRanking([line("A", 17, 28), line("B", 17, 24), line("C", 20, 30)]);
    expect(ranking.map((r) => [r.pseudo, r.rank])).toEqual([
      ["C", 1],
      ["B", 2],
      ["A", 3],
    ]);
  });

  it("says the credits on the lines they split, only there", () => {
    const ranking = expressRanking([line("A", 17, 28), line("B", 17, 24), line("C", 20, 30)]);
    expect(ranking.map((r) => [r.pseudo, r.showSpent])).toEqual([
      ["C", false],
      ["B", true],
      ["A", true],
    ]);
  });

  it("ranks the same points and the same credits ex aequo, then skips the next rank", () => {
    const ranking = expressRanking([
      line("Zoé", 17, 24),
      line("Ana", 17, 24),
      line("Max", 20, 30),
      line("Léo", 5, 20),
    ]);
    expect(ranking.map((r) => [r.pseudo, r.rank, r.showSpent])).toEqual([
      ["Max", 1, false],
      ["Ana", 2, false],
      ["Zoé", 2, false],
      ["Léo", 4, false],
    ]);
  });

  it("does not depend on the order the lines come in", () => {
    const lines = fc.uniqueArray(
      fc.record({
        userId: fc.uuid(),
        pseudo: fc.string({ minLength: 2, maxLength: 4 }),
        points: fc.integer({ min: 0, max: 50 }),
        spent: fc.integer({ min: 0, max: 100 }),
      }),
      { maxLength: 12, selector: (l) => l.userId },
    );
    fc.assert(
      fc.property(lines, (ls) => {
        const ranks = (input: ExpressScoreLine[]) =>
          Object.fromEntries(expressRanking(input).map((r) => [r.userId, r.rank]));
        expect(ranks([...ls].reverse())).toEqual(ranks(ls));
      }),
    );
  });
});
