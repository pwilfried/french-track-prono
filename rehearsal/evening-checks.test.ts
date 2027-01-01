import { describe, expect, it } from "vitest";

import {
  clubRanking,
  leagueTotals,
  lostOrChanged,
  percentile,
  roundWinners,
  type LockedFinal,
} from "./evening-checks";

const final = (name: string, result: string, predictions: Record<string, string>): LockedFinal => ({
  name,
  lock: name === "100 m" ? 1 : 2,
  result: result.split(" ").map((athlete, i) => ({ athlete, place: i + 1 })),
  predictions: Object.fromEntries(
    Object.entries(predictions).map(([player, podium]) => [
      player,
      { podium: podium.split(" ") as [string, string, string] },
    ]),
  ),
});
// ann: 12 (3 places and the perfect podium), ben: 3, cat: 0.
const first = final("100 m", "A B C D", { ann: "A B C", ben: "B C A", cat: "D E F" });
const second = final("200 m", "A B C D", { ann: "A B D", ben: "D E A", cat: "A B C" });
const everyone = new Set(["ann", "ben", "cat"]);
const league = { members: [...everyone], counted: { "100 m": everyone, "200 m": everyone } };

describe("the totals of a league", () => {
  it("adds up the finals, cards played", () => {
    const cards = [{ final: "100 m", player: "ben", joker: "double" as const }];
    expect(leagueTotals([first, second], { ...league, cards })).toEqual({
      ann: 18,
      ben: 7,
      cat: 12,
    });
  });

  it("leaves out a prediction its player did not add to the league", () => {
    const counted = { ...league.counted, "100 m": new Set(["ben", "cat"]) };
    expect(leagueTotals([first, second], { ...league, counted, cards: [] })).toMatchObject({
      ann: 6,
    });
  });

  it("halves a target once, however many members aim at it", () => {
    const cards = ["ben", "cat"].map((player) => ({
      final: "100 m",
      player,
      joker: "sabotage" as const,
      jokerFor: "ann",
    }));
    expect(leagueTotals([first, second], { ...league, cards })).toMatchObject({ ann: 12 });
  });

  it("gives a mirror the points of whoever led on the finals locked before, plus five", () => {
    const cards = [{ final: "200 m", player: "ben", joker: "miroir" as const }];
    expect(leagueTotals([first, second], { ...league, cards })).toMatchObject({ ben: 3 + 6 + 5 });
  });

  it("does not count, for the leader a mirror copies, a final locked at the same moment", () => {
    // Nobody has a point before: the first pseudo leads, ann, whatever cat won on the other final.
    const cards = [{ final: "200 m", player: "ben", joker: "miroir" as const }];
    const together = [
      { ...first, lock: 1, predictions: { ...first.predictions, cat: first.predictions.ann! } },
      { ...second, lock: 1 },
    ];
    together[0]!.predictions.ann = { podium: ["D", "E", "F"] };
    expect(leagueTotals(together, { ...league, cards })).toMatchObject({ ben: 3 + 6 + 5 });
  });
});

it("gives an athlete to the highest bid, the earliest one when two are equal", () => {
  const bid = (player: string, athlete: string, amount: number, at: string) => ({
    player,
    athlete,
    amount,
    at,
  });
  expect(
    roundWinners([
      bid("ann", "A", 10, "2027-01-01T20:00:00.000002"),
      bid("ben", "A", 12, "2027-01-01T20:00:00.000009"),
      bid("ann", "B", 7, "2027-01-01T20:00:00.000005"),
      bid("ben", "B", 7, "2027-01-01T20:00:00.000004"),
    ]),
  ).toEqual({ A: { player: "ben", amount: 12 }, B: { player: "ben", amount: 7 } });
});

it("ranks the clubs on the average of their players, from the minimum of players", () => {
  const clubOf = { ann: "Nord", ben: "Nord", cat: "Sud", dan: "Est", eve: "Est" };
  const points = { ann: 10, ben: 5, cat: 30, dan: 1, eve: 0, zoe: 50 };
  expect(clubRanking(points, clubOf, 2)).toEqual({
    Nord: { players: 2, average: 7.5, rank: 1 },
    Est: { players: 2, average: 0.5, rank: 2 },
  });
});

describe("what was accepted against what is kept", () => {
  it("finds a save lost, changed or kept without an answer that says so", () => {
    const accepted = { ann: "A B C", ben: "A C B", cat: "B A C" };
    const kept = { ann: "A B C", ben: "C A B", dan: "A B C" };
    expect(lostOrChanged(accepted, kept)).toEqual([
      "ben: changed",
      "cat: lost",
      "dan: never accepted",
    ]);
  });

  it("takes either answer for a save whose reply never came", () => {
    const unanswered = { ben: ["C A B"], dan: ["A B C"], eve: ["A B C"] };
    expect(lostOrChanged({ ben: "A C B" }, { ben: "C A B", dan: "A B C" }, unanswered)).toEqual([]);
  });
});

it("reads a percentile as the value that share of the list does not pass", () => {
  const list = Array.from({ length: 100 }, (_, i) => 100 - i);
  expect([percentile(list, 50), percentile(list, 95), percentile([], 95)]).toEqual([50, 95, 0]);
});
