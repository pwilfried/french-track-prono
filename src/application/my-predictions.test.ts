import { describe, expect, it } from "vitest";

import { OTHER_ATHLETE } from "@/domain/podium-draft";

import {
  getMyPlacedPredictions,
  getMyPredictionsToDo,
  getMyScoredPredictions,
  SCORED_PAGE_SIZE,
  type MyFinal,
  type MyPredictionsReader,
  type ScoredRow,
} from "./my-predictions";

const final = (id: string, startsAt: string): MyFinal => ({
  eventId: id,
  eventSlug: `slug-${id}`,
  competitionSlug: "meeting",
  competitionName: "Meeting",
  discipline: "100 m",
  gender: "F",
  startsAt,
  lockAt: startsAt,
});

const athletes = [
  { athleteId: "a", name: "Ana", rank: 2 },
  { athleteId: "b", name: "Bea", rank: 1 },
  { athleteId: "c", name: "Cleo", rank: 5 },
  { athleteId: "d", name: "Dora", rank: 3 },
];

function readerWith(parts: Partial<MyPredictionsReader>): MyPredictionsReader {
  return {
    toDo: async () => [],
    placed: async () => [],
    scored: async () => [],
    ...parts,
  };
}

describe("getMyPredictionsToDo", () => {
  it("gives the finals the reader finds without my podium", async () => {
    const toDo = [final("e1", "2027-06-25T18:00:00Z")];
    const reader = readerWith({ toDo: async (userId) => (userId === "me" ? toDo : []) });

    expect(await getMyPredictionsToDo({ reader }).execute({ userId: "me" })).toEqual(toDo);
  });
});

describe("getMyPlacedPredictions", () => {
  it("shows my podium with its names and jokers, grouped by evening", async () => {
    // Given two podiums of mine on one evening and one on the next, a joker on the first
    const reader = readerWith({
      placed: async () => [
        {
          final: final("e1", "2027-06-25T18:00:00Z"),
          podium: { first: "a", second: OTHER_ATHLETE, third: "c" },
          athletes: athletes.map((a) => ({ ...a, rank: null })),
          jokers: ["double", "double", "unknown"],
        },
        {
          final: final("e2", "2027-06-25T19:00:00Z"),
          podium: { first: "a", second: "b", third: "c" },
          athletes: [],
          jokers: [],
        },
        {
          final: final("e3", "2027-06-26T19:00:00Z"),
          podium: { first: "a", second: "b", third: "c" },
          athletes: [],
          jokers: [],
        },
      ],
    });

    // When I open « Posés »
    const evenings = await getMyPlacedPredictions({ reader }).execute({ userId: "me" });

    // Then the evenings keep their order, the first podium with its names and one Double
    expect(evenings.map((e) => [e.day, e.lines.map((l) => l.eventId)])).toEqual([
      ["2027-06-25", ["e1", "e2"]],
      ["2027-06-26", ["e3"]],
    ]);
    const first = evenings[0]!.lines[0]!;
    expect(first.picks.map((p) => p.name)).toEqual(["Ana", null, "Cleo"]);
    expect(first.picks.every((p) => p.hit === "pending")).toBe(true);
    expect(first.jokers).toEqual(["double"]);
  });
});

const scored = (id: string, startsAt: string, points: number): ScoredRow => ({
  final: final(id, startsAt),
  podium: { first: "a", second: "b", third: "c" },
  athletes,
  jokers: [],
  points,
  reasons: [
    { kind: "on_podium", slot: 1 },
    { kind: "on_podium", slot: 2 },
  ],
  jokerPoints: {},
});

describe("getMyScoredPredictions", () => {
  it("shows each pick with its real place, the reason and the total of the evening", async () => {
    const reader = readerWith({
      scored: async () => [
        scored("e1", "2027-06-25T19:00:00Z", 12),
        scored("e2", "2027-06-25T18:00:00Z", 8),
      ],
    });

    const { evenings, more } = await getMyScoredPredictions({ reader }).execute({
      userId: "me",
      competitionSlug: null,
      page: 1,
    });

    expect(more).toBe(false);
    expect(evenings).toHaveLength(1);
    expect(evenings[0]!.total).toBe(20);
    const line = evenings[0]!.lines[0]!;
    expect(line.picks).toEqual([
      { name: "Ana", hit: "misplaced", place: 2 },
      { name: "Bea", hit: "misplaced", place: 1 },
      { name: "Cleo", hit: "missed", place: 5 },
    ]);
    expect(line.headline).toEqual({ kind: "podium", onPodium: 2, exact: 0 });
  });

  it("gives the points a line joker made, none for a joker that plays on the league", async () => {
    const reader = readerWith({
      scored: async () => [
        {
          ...scored("e1", "2027-06-25T19:00:00Z", 12),
          jokers: ["double", "sabotage"],
          jokerPoints: { double: 24 },
        },
      ],
    });

    const { evenings } = await getMyScoredPredictions({ reader }).execute({
      userId: "me",
      competitionSlug: null,
      page: 1,
    });

    expect(evenings[0]!.lines[0]!.jokers).toEqual([
      { joker: "double", points: 24 },
      { joker: "sabotage", points: null },
    ]);
  });

  it("asks one page of the competition chosen, and tells when an older page exists", async () => {
    const asked: unknown[] = [];
    const reader = readerWith({
      scored: async (userId, page) => {
        asked.push({ userId, ...page });
        return Array.from({ length: page.limit }, (_, i) =>
          scored(`e${i}`, "2027-06-25T19:00:00Z", 1),
        );
      },
    });

    const { evenings, more } = await getMyScoredPredictions({ reader }).execute({
      userId: "me",
      competitionSlug: "meeting",
      page: 2,
    });

    expect(asked).toEqual([
      {
        userId: "me",
        competitionSlug: "meeting",
        offset: SCORED_PAGE_SIZE,
        limit: SCORED_PAGE_SIZE + 1,
      },
    ]);
    expect(more).toBe(true);
    expect(evenings[0]!.lines).toHaveLength(SCORED_PAGE_SIZE);
  });

  it("has no older page when the page is full and nothing is left", async () => {
    const reader = readerWith({
      scored: async () =>
        Array.from({ length: SCORED_PAGE_SIZE }, (_, i) =>
          scored(`e${i}`, "2027-06-25T19:00:00Z", 1),
        ),
    });

    const { more } = await getMyScoredPredictions({ reader }).execute({
      userId: "me",
      competitionSlug: null,
      page: 1,
    });

    expect(more).toBe(false);
  });

  it("gives no points for a line joker on a line computed before it existed", async () => {
    const reader = readerWith({
      scored: async () => [{ ...scored("e1", "2027-06-25T19:00:00Z", 12), jokers: ["safety_net"] }],
    });

    const { evenings } = await getMyScoredPredictions({ reader }).execute({
      userId: "me",
      competitionSlug: null,
      page: 1,
    });

    expect(evenings[0]!.lines[0]!.jokers).toEqual([{ joker: "safety_net", points: null }]);
  });
});
