import { describe, expect, it } from "vitest";

import { OTHER_ATHLETE } from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";

import { countPredictions, listMyEventMarks, listMyPredictions } from "./list-my-predictions";
import type { Prediction, PredictionRepository } from "./save-prediction";

const prediction = (userId: string, eventId: string): Prediction => ({
  userId,
  eventId,
  podium: { first: "a", second: "b", third: "c" },
});

function repositoryWith(all: Prediction[], gaps: PodiumGap[] = []): PredictionRepository {
  return {
    find: async () => null,
    save: async () => "saved",
    listGaps: async () => gaps,
    listForCompetition: async (userId) => all.filter((p) => p.userId === userId),
  };
}

describe("listMyPredictions", () => {
  it("returns the predictions of the player", async () => {
    const mine = [prediction("me", "e1"), prediction("me", "e2")];
    const useCase = listMyPredictions({ predictions: repositoryWith(mine) });

    expect(await useCase.execute({ userId: "me", competitionSlug: "c" })).toEqual(mine);
  });

  it("does not return the predictions of other players", async () => {
    const useCase = listMyPredictions({
      predictions: repositoryWith([prediction("me", "e1"), prediction("other", "e1")]),
    });

    const result = await useCase.execute({ userId: "me", competitionSlug: "c" });

    expect(result.map((p) => p.userId)).toEqual(["me"]);
  });
});

const noNames = { namesOf: async () => [] };

describe("listMyEventMarks", () => {
  it("gives each of my predicted events its points once they are computed", async () => {
    // Given two predictions of mine, the points computed for the first event only
    const useCase = listMyEventMarks({
      predictions: repositoryWith([prediction("me", "e1"), prediction("me", "e2")]),
      points: {
        listMine: async () => [{ userId: "me", eventId: "e1", points: 12, reasons: [] }],
      },
      athletes: noNames,
    });

    // When the events list asks for my marks
    const marks = await useCase.execute({ userId: "me", competitionSlug: "c" });

    // Then the first event shows its points, the second none yet
    expect(marks).toEqual([
      {
        eventId: "e1",
        points: 12,
        hits: { exact: 0, onPodium: 0, perfect: false },
        podium: [null, null, null],
        gaps: [],
      },
      { eventId: "e2", points: null, hits: null, podium: [null, null, null], gaps: [] },
    ]);
  });

  it("tells which athletes of a podium are to replace, on their event only (#3050)", async () => {
    const gap: PodiumGap = { eventId: "e1", athleteId: "a", name: "Ana", reason: "withdrawn" };
    const useCase = listMyEventMarks({
      predictions: repositoryWith([prediction("me", "e1"), prediction("me", "e2")], [gap]),
      points: { listMine: async () => [] },
      athletes: noNames,
    });

    const marks = await useCase.execute({ userId: "me", competitionSlug: "c" });

    expect(marks.map((m) => m.gaps)).toEqual([[gap], []]);
  });

  it("sums up what my podium got right, for the card of a finished event (#546)", async () => {
    // Given points computed for a perfect podium
    const useCase = listMyEventMarks({
      predictions: repositoryWith([prediction("me", "e1")]),
      points: {
        listMine: async () => [
          {
            userId: "me",
            eventId: "e1",
            points: 12,
            reasons: [
              { kind: "exact", slot: 1 },
              { kind: "exact", slot: 2 },
              { kind: "exact", slot: 3 },
              { kind: "perfect_podium" },
            ],
          },
        ],
      },
      athletes: noNames,
    });

    // When the events list asks for my marks
    const [mark] = await useCase.execute({ userId: "me", competitionSlug: "c" });

    // Then the card knows the three athletes are well placed and the podium perfect
    expect(mark?.hits).toEqual({ exact: 3, onPodium: 0, perfect: true });
  });

  it("names the athletes of my podium for the card of an event still open (#800)", async () => {
    // Given my podium: two known athletes and « autre athlète » in third
    const asked: string[][] = [];
    const useCase = listMyEventMarks({
      predictions: repositoryWith([
        {
          userId: "me",
          eventId: "e1",
          podium: { first: "a", second: "b", third: OTHER_ATHLETE },
        },
      ]),
      points: { listMine: async () => [] },
      athletes: {
        namesOf: async (ids) => {
          asked.push([...ids]);
          return [
            { athleteId: "b", name: "Bea Bolt", countryCode: "JAM" },
            { athleteId: "a", name: "Ana Fast", countryCode: "USA" },
          ];
        },
      },
    });

    // When the events list asks for my marks
    const [mark] = await useCase.execute({ userId: "me", competitionSlug: "c" });

    // Then the names come in podium order, read in one go, « autre athlète » left unnamed
    expect(mark?.podium).toEqual([
      { athleteId: "a", name: "Ana Fast", countryCode: "USA" },
      { athleteId: "b", name: "Bea Bolt", countryCode: "JAM" },
      null,
    ]);
    expect(asked).toEqual([["a", "b"]]);
  });
});

describe("countPredictions", () => {
  function perCompetition(byCompetition: Record<string, Prediction[]>): PredictionRepository {
    return {
      find: async () => null,
      save: async () => "saved",
      listGaps: async () => [],
      listForCompetition: async (userId, slug) =>
        (byCompetition[slug] ?? []).filter((p) => p.userId === userId),
    };
  }

  it("is zero for a player without any prediction", async () => {
    const useCase = countPredictions({
      predictions: perCompetition({ c1: [prediction("other", "e1")] }),
    });

    expect(await useCase.execute({ userId: "me", competitionSlugs: ["c1", "c2"] })).toBe(0);
  });

  it("counts the podiums of the player across the competitions", async () => {
    const useCase = countPredictions({
      predictions: perCompetition({
        c1: [prediction("me", "e1")],
        c2: [prediction("me", "e9"), prediction("other", "e9")],
      }),
    });

    expect(await useCase.execute({ userId: "me", competitionSlugs: ["c1", "c2"] })).toBe(2);
  });
});
