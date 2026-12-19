import { describe, expect, it } from "vitest";

import { getMySeason } from "./get-my-season";
import type { MySeasonData, MySeasonReader } from "./my-season-data";

const day = (d: number) => new Date(Date.UTC(2026, 7, d)).toISOString();

const empty: MySeasonData = {
  rank: null,
  players: 0,
  points: 0,
  lines: [],
  computedEvents: [],
  finals: [],
  predictedEventIds: [],
  frenchWinnerEventIds: [],
};

/** A reader that answers the same season and counts how often it is asked. */
function counting(data: MySeasonData) {
  const asked: string[][] = [];
  const reader: MySeasonReader = {
    async read(_userId, slugs) {
      asked.push(slugs);
      return data;
    },
  };
  return { reader, asked };
}

describe("my season on the profile", () => {
  it("adds up every competition: rank, players, points and the figures", async () => {
    // given two competitions, a rival ahead (20 then 0) and my predictions on both (12 then 3)
    const { reader } = counting({
      rank: 2,
      players: 2,
      points: 15,
      lines: [
        {
          eventId: "e1",
          eventStartsAt: day(1),
          points: 12,
          reasons: [{ kind: "perfect_podium" }],
          discipline: "100 m",
          gender: "F",
          family: "sprint",
        },
        {
          eventId: "e2",
          eventStartsAt: day(5),
          points: 3,
          reasons: [],
          discipline: "Lancer du poids",
          gender: "F",
          family: "throws",
        },
      ],
      computedEvents: [
        { eventId: "e1", startsAt: day(1), points: 32 },
        { eventId: "e2", startsAt: day(5), points: 3 },
      ],
      finals: [
        { eventId: "e1", startsAt: day(1), competitionSlug: "uc" },
        { eventId: "e2", startsAt: day(5), competitionSlug: "fr" },
      ],
      predictedEventIds: ["e1", "e2"],
      frenchWinnerEventIds: [],
    });
    // when my season is read
    const season = await getMySeason({ season: reader }).execute({
      userId: "me",
      competitionSlugs: ["uc", "fr"],
    });
    // then I am second of two with 15 points, my best shot is the perfect podium of the 100 m
    expect(season).toMatchObject({ rank: 2, players: 2, points: 15 });
    expect(season.stats).toMatchObject({ predictions: 2, perfectPodiums: 1 });
    expect(season.stats.curve.map((p) => [p.eventId, p.points, p.total])).toEqual([
      ["e1", 12, 12],
      ["e2", 3, 15],
    ]);
    // and the average of the two players on my events: (12 + 20) / 2, then (3 + 0) / 2 more
    expect(season.average).toEqual([16, 17.5]);
    expect(season.stats.bestShot).toMatchObject({
      eventId: "e1",
      discipline: "100 m",
      perfect: true,
    });
    // and my animal is the Guépard of the sprint, the Ours of the throws next to reach
    expect(season.animal).toBe("guepard");
    expect(season.band.find((b) => b.animal === "ours")?.points).toBe(3);
    expect(season.toReach).toEqual({ animal: "ours", points: 9 });
  });

  it("reads the season once, whatever the number of competitions", async () => {
    // given a season of one competition, then one of twelve
    const one = counting(empty);
    const twelve = counting(empty);
    const slugs = Array.from({ length: 12 }, (_, i) => `c${i}`);
    // when each is read
    await getMySeason({ season: one.reader }).execute({ userId: "me", competitionSlugs: ["c0"] });
    await getMySeason({ season: twelve.reader }).execute({ userId: "me", competitionSlugs: slugs });
    // then each asks the database once, with every competition of the season
    expect(one.asked).toEqual([["c0"]]);
    expect(twelve.asked).toEqual([slugs]);
  });

  it("has no rank before the first point", async () => {
    const season = await getMySeason({ season: counting(empty).reader }).execute({
      userId: "me",
      competitionSlugs: ["uc"],
    });
    expect(season).toMatchObject({ rank: null, players: 0, points: 0, animal: null });
  });
});
