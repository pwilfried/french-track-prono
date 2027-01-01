import { describe, expect, it } from "vitest";

import { OTHER_ATHLETE } from "@/domain/podium-draft";

import {
  getMyPlacedPredictions,
  getMyLeagueScope,
  getMyPredictionsToDo,
  getMyToDoScope,
  getMyScoredPredictions,
  SCORED_PAGE_SIZE,
  myToPlay,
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
  family: "sprint",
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
    myLeagues: async () => [],
    placed: async () => [],
    scored: async () => [],
    ...parts,
  };
}

describe("getMyPredictionsToDo", () => {
  const now = new Date("2027-06-24T08:00:00Z");
  const inSlug = (id: string, at: string, competitionSlug: string): MyFinal => ({
    ...final(id, at),
    competitionSlug,
  });

  it("counts the open finals of the competitions of my leagues, each once", async () => {
    // Given two leagues that share a competition, and an open final of a third competition
    const paris = inSlug("e1", "2027-06-25T18:00:00Z", "paris");
    const rome = inSlug("e2", "2027-06-26T18:00:00Z", "rome");
    const oslo = inSlug("e3", "2027-06-27T18:00:00Z", "oslo");
    const reader = readerWith({
      toDo: async () => [paris, rome, oslo],
      myLeagues: async () => [
        { name: "Les Potes", competitionSlugs: ["paris", "rome"] },
        { name: "Bureau", competitionSlugs: ["paris"] },
      ],
    });

    // When I read what is to do
    const toDo = await getMyPredictionsToDo({ reader }).execute({ userId: "me", now });

    // Then every final of my leagues' competitions shows once, and the other competition not
    expect(toDo.map((f) => f.eventId)).toEqual(["e1", "e2"]);
  });

  it("shows only the next evening to a player without a league", async () => {
    // Given no league, tonight's two finals and a later one
    const a = final("e1", "2027-06-25T18:00:00Z");
    const b = final("e2", "2027-06-25T19:00:00Z");
    const later = final("e3", "2027-06-27T18:00:00Z");
    const reader = readerWith({ toDo: async () => [a, b, later] });

    const toDo = await getMyPredictionsToDo({ reader }).execute({ userId: "me", now });

    expect(toDo.map((f) => f.eventId)).toEqual(["e1", "e2"]);
  });

  it("does not count a locked final", async () => {
    const locked = {
      ...inSlug("e1", "2027-06-23T18:00:00Z", "paris"),
      lockAt: "2027-06-23T17:00:00Z",
    };
    const reader = readerWith({
      toDo: async () => [locked],
      myLeagues: async () => [{ name: "Les Potes", competitionSlugs: ["paris"] }],
    });

    expect(await getMyPredictionsToDo({ reader }).execute({ userId: "me", now })).toEqual([]);
  });

  it("is empty when nothing is open", async () => {
    expect(
      await getMyPredictionsToDo({ reader: readerWith({}) }).execute({ userId: "me", now }),
    ).toEqual([]);
  });
});

describe("getMyToDoScope", () => {
  const now = new Date("2027-06-24T08:00:00Z");
  const inSlug = (id: string, at: string, competitionSlug: string): MyFinal => ({
    ...final(id, at),
    competitionSlug,
  });

  it("gives a player without a league free predictions, with no league name", async () => {
    const a = final("e1", "2027-06-25T18:00:00Z");
    const reader = readerWith({ toDo: async () => [a] });

    const scope = await getMyToDoScope({ reader }).execute({ userId: "me", now });

    expect(scope).toEqual({ finals: [a], leagueNames: [], free: true, outside: 0, waiting: 0 });
  });

  it("gives a player in two leagues their names and the finals outside them", async () => {
    const paris = inSlug("e1", "2027-06-25T18:00:00Z", "paris");
    const oslo = inSlug("e2", "2027-06-26T18:00:00Z", "oslo");
    const rome = inSlug("e3", "2027-06-27T18:00:00Z", "rome");
    const reader = readerWith({
      toDo: async () => [paris, oslo, rome],
      myLeagues: async () => [
        { name: "Les Potes", competitionSlugs: ["paris"] },
        { name: "Bureau", competitionSlugs: ["paris", "rome"] },
        { name: "Vide", competitionSlugs: [] },
      ],
    });

    const scope = await getMyToDoScope({ reader }).execute({ userId: "me", now });

    expect(scope.free).toBe(false);
    expect(scope.leagueNames).toEqual(["Les Potes", "Bureau"]);
    expect(scope.finals.map((f) => f.eventId)).toEqual(["e1", "e3"]);
    expect(scope.outside).toBe(1);
  });

  it("keeps the finals waiting for their rounds out of what is to do, and counts mine (#3145)", async () => {
    // Given, in my league, an open final and one waiting; one waiting outside it
    const waiting = (f: MyFinal) => ({ ...f, awaitsRounds: true });
    const toDo = async () => [
      waiting(inSlug("e1", "2027-06-25T18:00:00Z", "paris")),
      inSlug("e2", "2027-06-26T18:00:00Z", "paris"),
      waiting(inSlug("e3", "2027-06-26T19:00:00Z", "oslo")),
    ];
    const myLeagues = async () => [{ name: "Les Potes", competitionSlugs: ["paris"] }];
    const read = (parts: Partial<MyPredictionsReader>) =>
      getMyToDoScope({ reader: readerWith(parts) }).execute({ userId: "me", now });

    // Then only the open one is to do; without a league every one waiting counts
    const scope = await read({ toDo, myLeagues });
    expect(scope.finals.map((f) => f.eventId)).toEqual(["e2"]);
    expect(scope).toMatchObject({ outside: 0, waiting: 1 });
    const free = await read({ toDo });
    expect(free.finals.map((f) => f.eventId)).toEqual(["e2"]);
    expect(free.waiting).toBe(2);
  });

  it("always keeps a podium to complete, outside my leagues or another day (#3050)", async () => {
    // Given tonight's final, and a podium of mine an athlete left, later and in no league of mine
    const tonight = inSlug("e1", "2027-06-25T18:00:00Z", "paris");
    const incomplete: MyFinal = {
      ...inSlug("e2", "2027-06-28T18:00:00Z", "oslo"),
      gaps: [{ eventId: "e2", athleteId: "a", name: "Ana", reason: "withdrawn" }],
    };
    const toDo = async () => [tonight, incomplete];
    const myLeagues = async () => [{ name: "Les Potes", competitionSlugs: ["paris"] }];

    for (const parts of [{ toDo }, { toDo, myLeagues }]) {
      const scope = await getMyToDoScope({ reader: readerWith(parts) }).execute({
        userId: "me",
        now,
      });
      expect(scope.finals.map((f) => f.eventId)).toEqual(["e1", "e2"]);
      expect(scope.outside).toBe(0);
    }
  });

  it("marks a competition outside my leagues as for the general ranking", async () => {
    const reader = readerWith({
      myLeagues: async () => [{ name: "Les Potes", competitionSlugs: ["paris"] }],
    });

    const scope = await getMyLeagueScope({ reader }).execute({ userId: "me" });

    expect(scope.namesOf("paris")).toEqual(["Les Potes"]);
    expect(scope.namesOf("oslo")).toEqual([]);
    expect(scope.free).toBe(false);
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

describe("myToPlay", () => {
  const scope = { free: false, leagueNames: ["Les Potes"], outside: 0, waiting: 2 };
  const now = new Date("2027-06-25T12:00:00Z");
  const at = (id: string, competition: string, startsAt: string): MyFinal => ({
    ...final(id, startsAt),
    competitionSlug: competition,
    competitionName: competition.toUpperCase(),
  });

  it("puts tonight's finals first, mine and to do, and the rest by competition", () => {
    // Given two finals to do and one placed tonight in Lisbon, one later there, two in Monaco
    const toDo = [
      at("l1", "lisbon", "2027-06-25T18:00:00Z"),
      at("l3", "lisbon", "2027-06-25T19:00:00Z"),
      at("l4", "lisbon", "2027-06-26T18:00:00Z"),
      at("m1", "monaco", "2027-06-28T18:00:00Z"),
      at("m2", "monaco", "2027-06-29T18:00:00Z"),
    ];
    const placed = [at("l2", "lisbon", "2027-06-25T18:30:00Z")];

    // When « À jouer » is shown
    const view = myToPlay(toDo, placed, now, scope);

    // Then the evening is tonight in Lisbon, one of its three podiums placed
    expect(view.evening).toMatchObject({
      competitionName: "LISBON",
      firstLockAt: "2027-06-25T18:00:00Z",
    });
    expect(view.evening!.finals.map((f) => [f.eventId, f.placed])).toEqual([
      ["l1", false],
      ["l2", true],
      ["l3", false],
    ]);
    // And later: Lisbon tomorrow, then Monaco, the total counting every final to do
    expect(view.later.map((g) => [g.competitionName, g.finals.length])).toEqual([
      ["LISBON", 1],
      ["MONACO", 2],
    ]);
    expect(view.total).toBe(5);
  });

  it("keeps an evening where everything is placed, the locked podiums left out", () => {
    const placed = [
      at("gone", "lisbon", "2027-06-25T10:00:00Z"),
      at("l1", "lisbon", "2027-06-25T18:00:00Z"),
    ];

    const view = myToPlay([], placed, now, scope);

    expect(view.evening!.finals.map((f) => [f.eventId, f.placed])).toEqual([["l1", true]]);
    expect(view.later).toEqual([]);
  });

  it("has no evening without an open final", () => {
    expect(myToPlay([], [], now, scope)).toEqual({ evening: null, later: [], total: 0, ...scope });
  });
});
