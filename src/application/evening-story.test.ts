import { describe, expect, it } from "vitest";

import type { EveningCounts, StoryFinalCounts } from "@/domain/evening-story";

import { UseCaseError } from "./errors";
import { getEveningStory, type EveningStoryReader } from "./evening-story";

/** The port as the database answers: the evening to an admin, NOT_ADMIN to anyone else. */
const readerOf = (evening: EveningCounts | null, admin: boolean): EveningStoryReader => ({
  async read() {
    if (!admin) throw new UseCaseError("NOT_ADMIN");
    return evening;
  },
});

/** A final predicted by `predictions` players, all of them right. */
const final = (eventId: string, predictions: number): StoryFinalCounts => ({
  eventId,
  slug: eventId,
  discipline: "100 m",
  gender: "F",
  family: "sprint",
  startsAt: "2031-01-08T19:00:00Z",
  lockAt: "2031-01-08T19:00:00Z",
  locked: true,
  cancelled: false,
  finished: true,
  counts: {
    predictions,
    exactPlaces: predictions * 3,
    perfect: predictions,
    athletes: (
      [
        ["first", 1],
        ["second", 2],
        ["third", 3],
      ] as const
    ).map(([place, rank]) => ({
      athleteId: `${eventId}-${place}`,
      name: `Inventée ${place}`,
      countryCode: "FRA",
      ...{ first: 0, second: 0, third: 0, [place]: predictions },
      rank,
      withoutOdds: false,
    })),
    others: { first: 0, second: 0, third: 0 },
    challenge: null,
  },
});

const execute = (evening: EveningCounts | null, admin = true) =>
  getEveningStory({ story: readerOf(evening, admin) }).execute({
    competitionSlug: "meeting",
    day: "2031-01-08",
  });

describe("the figures of an evening for the stories", () => {
  it("gives an admin the figures of each image, a reason for the ones that wait", async () => {
    // Given an evening with a final of 45 predictions and one of 12
    const evening = {
      competitionName: "Meeting inventé",
      players: 50,
      finals: [final("few", 12), final("many", 45)],
    };

    // When an admin reads it
    const story = await execute(evening);

    // Then the players' podium opens on the first, and the second says why it waits
    expect(story.proposed.playersPodium).toBe("many");
    expect(story.finals[0]!.playersPodium).toEqual({
      ready: false,
      gap: { reason: "TOO_FEW_PREDICTIONS", predictions: 12 },
    });
    expect(story.finals[1]!.officialPodium).toMatchObject({ ready: true, perfectPercent: 100 });
    expect(story.recap).toMatchObject({ ready: true, players: 50, predictions: 57, finals: 2 });
  });

  it("refuses a player who is not an admin", async () => {
    await expect(execute(null, false)).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("knows no evening without a final", async () => {
    await expect(execute(null)).rejects.toEqual(new UseCaseError("STORY_EVENING_UNKNOWN"));
  });
});
