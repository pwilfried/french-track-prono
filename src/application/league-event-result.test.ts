import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import { getLeagueEventResult, leagueSheet } from "./league-event-result";
import type { LeagueJokerPlay } from "./league-jokers";
import type { LeagueMember, LeagueRepository } from "./leagues";
import type { RankingLine } from "./rankings";
import type { RevealedPrediction } from "./reveal";

const outfit = { ...DEFAULT_OUTFIT, number: 7, color: "blue" } as const;
const prediction = (userId: string, score: RevealedPrediction["score"]): RevealedPrediction => ({
  predictionId: `p-${userId}`,
  userId,
  pseudo: userId,
  outfit,
  podium: { first: "a", second: "b", third: "c" },
  reactions: [],
  score,
});
const member = (userId: string, countedEvents = ["e1"]): LeagueMember => ({
  userId,
  pseudo: userId,
  outfit,
  countedEvents,
});
const leagues = (members: LeagueMember[] | null) =>
  ({ members: async () => members }) as unknown as LeagueRepository;

function world(input: {
  locked?: boolean;
  predictions: RevealedPrediction[];
  members: LeagueMember[] | null;
  plays?: LeagueJokerPlay[];
  /** The score lines of the league's competitions; absent: none. */
  lines?: RankingLine[];
}) {
  return getLeagueEventResult({
    ranking: { competitionLines: async () => input.lines ?? [] },
    reveal: {
      listForEvent: async () => ({
        locked: input.locked ?? true,
        predictions: input.predictions,
      }),
    },
    leagues: leagues(input.members),
    jokers: { plays: async () => input.plays ?? [] },
  });
}

const scoreLine = (userId: string, eventId: string, points: number, day: string): RankingLine => ({
  userId,
  pseudo: userId,
  outfit,
  points,
  reasons: [],
  eventId,
  eventStartsAt: `2026-11-${day}T19:00:00.000Z`,
});
const league = { competitionSlugs: ["c"] };

describe("getLeagueEventResult", () => {
  it("counts the sabotage and the mirror as the league's ranking does (#1262)", async () => {
    // Given Ana leading after e1; on e2 Ana 21, Bob 42, Cid 7, Ana sabotages Bob, Cid plays the mirror
    const lines = [
      scoreLine("ana", "e1", 30, "23"),
      scoreLine("bob", "e1", 20, "23"),
      scoreLine("cid", "e1", 0, "23"),
      scoreLine("ana", "e2", 21, "24"),
      scoreLine("bob", "e2", 42, "24"),
      scoreLine("cid", "e2", 7, "24"),
    ];
    const members = ["ana", "bob", "cid"].map((id) => member(id, ["e1", "e2"]));

    // When the result of e2 is read in the league
    const result = await world({
      predictions: [
        prediction("ana", { points: 21, reasons: [] }),
        prediction("bob", { points: 42, reasons: [] }),
        prediction("cid", { points: 7, reasons: [] }),
      ],
      members,
      lines,
      plays: [
        { userId: "ana", eventId: "e2", joker: "sabotage", target: "bob" },
        { userId: "cid", eventId: "e2", joker: "mirror" },
      ],
    }).execute({ leagueId: "l1", eventId: "e2", league });

    // Then Bob counts 21, Cid the 21 of the leader Ana + 5: the points of the league's ranking
    expect(result.lines.map((l) => [l.userId, l.rank, l.points, l.joker])).toEqual([
      ["cid", 1, 26, "mirror"],
      ["ana", 2, 21, "sabotage"],
      ["bob", 2, 21, null],
    ]);
  });

  it("ranks every member's prediction by their points in the league, the joker counted", async () => {
    // Given three members: Bob doubles his 5 points, Ana and Zoé made 7.
    const result = await world({
      predictions: [
        prediction("zoe", { points: 7, reasons: [] }),
        prediction("bob", { points: 5, reasons: [], jokers: { double: 10 } }),
        prediction("ana", { points: 7, reasons: [] }),
      ],
      members: [member("ana"), member("bob"), member("zoe")],
      plays: [
        { userId: "bob", eventId: "e1", joker: "double" },
        { userId: "ana", eventId: "e2", joker: "double" },
      ],
    }).execute({ leagueId: "l1", eventId: "e1", league });

    // Then Bob leads with 10; Ana and Zoé share the 2nd place, by pseudo.
    expect(result.lines.map((l) => [l.userId, l.rank, l.points, l.joker])).toEqual([
      ["bob", 1, 10, "double"],
      ["ana", 2, 7, null],
      ["zoe", 2, 7, null],
    ]);
    expect(result.without).toEqual([]);
  });

  it("puts the members without a prediction in the league apart, and the unscored last", async () => {
    // Given Eve did not predict, Max did not add his podium to the league, Léa is not scored yet.
    const result = await world({
      predictions: [
        prediction("lea", null),
        prediction("max", { points: 9, reasons: [] }),
        prediction("ana", { points: 3, reasons: [] }),
      ],
      members: [member("ana"), member("eve"), member("lea"), member("max", [])],
    }).execute({ leagueId: "l1", eventId: "e1", league });

    expect(result.lines.map((l) => [l.userId, l.rank])).toEqual([
      ["ana", 1],
      ["lea", null],
    ]);
    expect(result.without.map((m) => m.userId)).toEqual(["eve", "max"]);
  });

  it("refuses before the lock, as the reveal", async () => {
    await expect(
      world({ locked: false, predictions: [], members: [member("ana")] }).execute({
        leagueId: "l1",
        eventId: "e1",
        league,
      }),
    ).rejects.toEqual(new UseCaseError("EVENT_NOT_LOCKED"));
  });

  it("refuses a league I cannot see with LEAGUE_NOT_FOUND", async () => {
    await expect(
      world({ predictions: [], members: null }).execute({ leagueId: "l1", eventId: "e1", league }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });
});

describe("leagueSheet (#1453)", () => {
  const official = [
    { athleteId: "a", rank: 1 },
    { athleteId: "b", rank: 2 },
    { athleteId: "c", rank: 3 },
  ];
  const withPodium = (userId: string, first: string, points: number) => ({
    ...prediction(userId, { points, reasons: [] }),
    podium: { first, second: "b", third: "c" },
  });

  it("tells the league's favourite for the first place and its perfect podiums", async () => {
    // Given three members of a league, two of them on Ana first
    const members = ["ana", "bob", "cid"].map((id) => member(id));
    const result = await world({
      predictions: [
        withPodium("ana", "a", 30),
        withPodium("bob", "a", 30),
        withPodium("cid", "d", 6),
      ],
      members,
    }).execute({ leagueId: "l1", eventId: "e1", league });

    // When its sheet is made
    const sheet = leagueSheet(result, official);

    // Then « a » is the favourite, right, and two of three found the perfect podium
    expect(sheet.favourite).toEqual({ athleteId: "a", count: 2, total: 3, right: true });
    expect(sheet.perfect).toEqual({ count: 2, total: 3 });
    expect(sheet.lines.map((l) => l.userId)).toEqual(["ana", "bob", "cid"]);
  });

  it("has no favourite when the first place is shared", async () => {
    const members = ["ana", "bob"].map((id) => member(id));
    const result = await world({
      predictions: [withPodium("ana", "a", 30), withPodium("bob", "d", 6)],
      members,
    }).execute({ leagueId: "l1", eventId: "e1", league });

    expect(leagueSheet(result, official).favourite).toBeNull();
  });
});
