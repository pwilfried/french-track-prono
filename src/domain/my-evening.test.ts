import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  closingWithinADay,
  laterByCompetition,
  nextEvening,
  nextInEvening,
  readEveningChain,
  EVENING_CHAIN_MAX,
} from "./my-evening";

type F = { id: string; competitionSlug: string; startsAt: string; lockAt: string };

const f = (id: string, competitionSlug: string, startsAt: string, lockAt = startsAt): F => ({
  id,
  competitionSlug,
  startsAt,
  lockAt,
});

const now = new Date("2027-06-25T12:00:00Z");

describe("closingWithinADay", () => {
  it("counts the open finals that lock within 24 hours, not later ones nor locked ones", () => {
    const finals = [
      f("past", "a", "2027-06-25T11:00:00Z"),
      f("tonight", "a", "2027-06-25T18:00:00Z"),
      f("edge", "a", "2027-06-26T12:00:00Z"),
      f("later", "a", "2027-06-26T12:00:01Z"),
    ];

    expect(closingWithinADay(finals, now)).toBe(2);
  });
});

describe("nextEvening", () => {
  it("is the competition day of the first final to lock, with that competition's finals of the day", () => {
    const finals = [
      f("lis-2", "lisbon", "2027-06-25T19:30:00Z"),
      f("mon-1", "monaco", "2027-06-25T19:00:00Z"),
      f("lis-1", "lisbon", "2027-06-25T18:30:00Z"),
      f("lis-tomorrow", "lisbon", "2027-06-26T18:30:00Z"),
    ];

    const evening = nextEvening(finals, now);

    expect(evening?.competitionSlug).toBe("lisbon");
    expect(evening?.finals.map((x) => x.id)).toEqual(["lis-1", "lis-2"]);
  });

  it("keeps a final after midnight in the evening before", () => {
    const finals = [
      f("late", "a", "2027-06-25T23:30:00Z"),
      f("first", "a", "2027-06-25T20:00:00Z"),
    ];

    expect(nextEvening(finals, now)?.finals.map((x) => x.id)).toEqual(["first", "late"]);
  });

  it("leaves the locked finals out", () => {
    const finals = [f("gone", "a", "2027-06-25T11:00:00Z"), f("open", "b", "2027-06-25T20:00:00Z")];

    expect(nextEvening(finals, now)?.finals.map((x) => x.id)).toEqual(["open"]);
  });

  it("is null without an open final", () => {
    expect(nextEvening([f("gone", "a", "2027-06-25T11:00:00Z")], now)).toBeNull();
  });
});

describe("laterByCompetition", () => {
  it("groups the finals by competition, the first to start first, with the days they span", () => {
    const finals = [
      f("m2", "monaco", "2027-07-02T18:00:00Z"),
      f("l1", "lisbon", "2027-06-28T18:00:00Z"),
      f("m1", "monaco", "2027-06-30T18:00:00Z"),
      f("l2", "lisbon", "2027-06-29T18:00:00Z"),
    ];

    const groups = laterByCompetition(finals);

    expect(groups.map((g) => g.competitionSlug)).toEqual(["lisbon", "monaco"]);
    expect(groups[0]).toMatchObject({ firstDay: "2027-06-28", lastDay: "2027-06-29" });
    expect(groups[0]!.finals.map((x) => x.id)).toEqual(["l1", "l2"]);
    expect(groups[1]!.finals.map((x) => x.id)).toEqual(["m1", "m2"]);
  });

  it("spans the true Paris dates of its finals, a night one too (#3054)", () => {
    // 03:30 on 20 January and 03:40 on 21 January, in Paris.
    const [asia] = laterByCompetition([
      f("first", "asia", "2027-01-20T02:30:00Z"),
      f("second", "asia", "2027-01-21T02:40:00Z"),
    ]);

    expect(asia).toMatchObject({ firstDay: "2027-01-20", lastDay: "2027-01-21" });
  });

  it("loses no final and adds none, whatever the order", () => {
    const arb = fc.array(
      fc.record({
        id: fc.uuid(),
        competitionSlug: fc.constantFrom("a", "b", "c"),
        startsAt: fc
          .integer({ min: 0, max: 30 * 86_400 })
          .map((s) => new Date(Date.parse("2027-06-01T00:00:00Z") + s * 1000).toISOString()),
      }),
    );
    fc.assert(
      fc.property(arb, (finals) => {
        const ids = laterByCompetition(finals.map((x) => ({ ...x, lockAt: x.startsAt })))
          .flatMap((g) => g.finals.map((x) => x.id))
          .sort();
        expect(ids).toEqual(finals.map((x) => x.id).sort());
      }),
    );
  });
});

describe("the evening chain", () => {
  it("reads the slugs of the URL, keeping only valid ones, without duplicates, bounded", () => {
    const many = Array.from({ length: EVENING_CHAIN_MAX + 5 }, (_, i) => `e-${i}`).join(",");

    expect(readEveningChain("100m-f,../x,100m-f,saut-h")).toEqual(["100m-f", "saut-h"]);
    expect(readEveningChain(undefined)).toEqual([]);
    expect(readEveningChain("")).toEqual([]);
    expect(readEveningChain(many)).toHaveLength(EVENING_CHAIN_MAX);
  });

  it("gives the final after the current one, none after the last or outside the chain", () => {
    expect(nextInEvening(["a", "b", "c"], "a")).toBe("b");
    expect(nextInEvening(["a", "b", "c"], "c")).toBeNull();
    expect(nextInEvening(["a", "b"], "z")).toBeNull();
  });
});
