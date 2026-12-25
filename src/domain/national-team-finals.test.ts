import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { NATIONAL_TEAM_DEFAULTS } from "./national-team";
import {
  compareTeams,
  finalPlacePoints,
  finalsSummary,
  nationalTeamScore,
  type FrenchFinalist,
} from "./national-team-finals";

const { finalPoints } = NATIONAL_TEAM_DEFAULTS;
const finalist = (
  athleteId: string,
  place: number,
  event = "100 m",
  more: Partial<FrenchFinalist> = {},
): FrenchFinalist => ({
  athleteId,
  name: athleteId,
  event,
  family: "sprint",
  place,
  team: false,
  ...more,
});
const pick = (athleteId: string) => ({ athleteId });

describe("finalPlacePoints", () => {
  it("gives 8 points to the 1st down to 1 to the 8th, nothing after", () => {
    expect([1, 2, 7, 8, 9, 40].map((place) => finalPlacePoints(finalPoints, place))).toEqual([
      8, 7, 2, 1, 0, 0,
    ]);
  });
  it("follows the points of the championship", () => {
    expect(finalPlacePoints([20, 10, 5, 0, 0, 0, 0, 0], 2)).toBe(10);
    expect(finalPlacePoints([20, 10, 5, 0, 0, 0, 0, 0], 4)).toBe(0);
  });
});

describe("finalsSummary", () => {
  it("shares the points of France between the picks and the forgotten", () => {
    const summary = finalsSummary(
      finalPoints,
      [pick("zoe"), pick("tom")],
      [finalist("zoe", 2), finalist("sam", 3, "200 m")],
    );
    expect(summary).toMatchObject({ france: 13, mine: 7 });
    expect(summary.scored).toEqual([
      {
        athleteId: "zoe",
        name: "zoe",
        family: "sprint",
        places: [{ event: "100 m", place: 2 }],
        points: 7,
      },
    ]);
    expect(summary.forgotten.map((a) => [a.athleteId, a.points])).toEqual([["sam", 6]]);
  });

  it("gives each athlete tied in a final the points of the place they share", () => {
    // Two 3rds, so nobody is 4th.
    const { scored } = finalsSummary(
      finalPoints,
      [pick("ana"), pick("bea"), pick("cleo")],
      [finalist("bea", 3), finalist("cleo", 5), finalist("ana", 3)],
    );
    expect(scored.map((a) => [a.athleteId, a.points])).toEqual([
      ["ana", 6],
      ["bea", 6],
      ["cleo", 4],
    ]);
  });

  it("adds up the finals of an athlete in two events, the best place first", () => {
    const { mine, scored } = finalsSummary(
      finalPoints,
      [pick("jade")],
      [finalist("jade", 7, "10 000 m"), finalist("jade", 5, "5000 m", { family: "long" })],
    );
    expect(mine).toBe(6);
    expect(scored).toEqual([
      {
        athleteId: "jade",
        name: "jade",
        family: "long",
        places: [
          { event: "5000 m", place: 5 },
          { event: "10 000 m", place: 7 },
        ],
        points: 6,
      },
    ]);
  });

  it("leaves the relays out, for France too", () => {
    const relay = finalist("france", 1, "Relais 4x100 m", { team: true, family: "relay" });
    expect(finalsSummary(finalPoints, [pick("france")], [relay])).toEqual({
      france: 0,
      mine: 0,
      scored: [],
      forgotten: [],
    });
  });

  it("lists nobody without points", () => {
    const scale = [5, 0, 0, 0, 0, 0, 0, 0];
    const { scored, forgotten } = finalsSummary(
      scale,
      [pick("ana")],
      [finalist("ana", 2), finalist("bea", 2)],
    );
    expect([...scored, ...forgotten]).toEqual([]);
  });

  it("computes everything again from a corrected result, whatever the order of the lines", () => {
    const picks = [pick("ana")];
    const before = [finalist("ana", 2), finalist("bea", 1)];
    const after = [finalist("ana", 1), finalist("bea", 2)];
    expect(finalsSummary(finalPoints, picks, before).mine).toBe(7);
    expect(finalsSummary(finalPoints, picks, after).mine).toBe(8);
    expect(finalsSummary(finalPoints, picks, [...after].reverse())).toEqual(
      finalsSummary(finalPoints, picks, after),
    );
  });

  it("never gives a player more than France, and loses no point", () => {
    const line = fc.record({
      athleteId: fc.constantFrom("a", "b", "c", "d"),
      event: fc.constantFrom("100 m", "200 m"),
      place: fc.integer({ min: 1, max: 12 }),
      team: fc.boolean(),
    });
    fc.assert(
      fc.property(
        fc.uniqueArray(line, { selector: (l) => `${l.athleteId}${l.event}` }),
        fc.subarray(["a", "b", "c", "d"]),
        (lines, picks) => {
          const finals = lines.map((l) => finalist(l.athleteId, l.place, l.event, l));
          const s = finalsSummary(finalPoints, picks.map(pick), finals);
          const sum = (list: { points: number }[]) => list.reduce((n, a) => n + a.points, 0);
          expect(sum(s.scored)).toBe(s.mine);
          expect(s.mine + sum(s.forgotten)).toBe(s.france);
        },
      ),
    );
  });
});

describe("nationalTeamScore", () => {
  it("adds the announcement and the finals of the picks only", () => {
    expect(
      nationalTeamScore({
        picks: [pick("ana"), pick("tom")],
        finalPoints,
        selected: [
          { athleteId: "ana", points: 3, rare: true },
          { athleteId: "bea", points: 1, rare: false },
        ],
        finals: [finalist("ana", 1), finalist("bea", 2)],
      }),
    ).toBe(11);
  });
});

describe("compareTeams", () => {
  it("splits the picks two players share from the others", () => {
    const team = (...ids: string[]) => ids.map(pick);
    expect(compareTeams(team("a", "b", "c"), team("d", "c", "a"))).toEqual({
      common: team("c", "a"),
      theirs: team("d"),
      mine: team("b"),
    });
  });
});
