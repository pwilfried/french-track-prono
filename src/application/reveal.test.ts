import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { UseCaseError } from "./errors";
import type { LeagueMember, LeagueRepository } from "./leagues";
import {
  listEventPredictions,
  revealFilter,
  type RevealedPrediction,
  type RevealRepository,
} from "./reveal";

const prediction = (userId: string, pseudo: string): RevealedPrediction => ({
  predictionId: `p-${userId}`,
  userId,
  pseudo,
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
  podium: { first: "a", second: "b", third: "c" },
  reactions: [],
  score: null,
});
const reveal = (locked: boolean, predictions: RevealedPrediction[]): RevealRepository => ({
  listForEvent: async () => ({ locked, predictions }),
});
const member = (userId: string): LeagueMember => ({
  userId,
  pseudo: userId,
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
});
const leagues = (
  members: LeagueMember[] | null | ((leagueId: string) => LeagueMember[] | null),
): LeagueRepository => ({
  create: async () => Promise.reject(new Error("unused")),
  addCompetition: async () => "added",
  addFamily: async () => "added",
  listPublic: async () => [],
  joinPublic: async () => ({ outcome: "unknown_code" }),
  inviteStatus: async () => "unknown",
  inviteJokers: async () => null,
  report: async () => "unknown",
  join: async () => ({ outcome: "unknown_code" }),
  listMine: async () => [],
  members: async (leagueId) => (typeof members === "function" ? members(leagueId) : members),
  leave: async () => "left",
  handOver: async () => "done",
  removeMember: async () => "removed",
  changeCode: async () => ({ outcome: "not_owner" }),
  closeLeague: async () => "not_owner",
  reopenLeague: async () => "not_owner",
  listLeft: async () => [],
  rejoin: async () => ({ outcome: "unknown_code" }),
});
const all = [prediction("z", "Zoé"), prediction("a", "ana"), prediction("b", "Bob")];

describe("listEventPredictions", () => {
  it("reveals everyone's podium after the lock, by pseudo", async () => {
    const result = await listEventPredictions({
      reveal: reveal(true, all),
      leagues: leagues(null),
    }).execute({
      eventId: "e1",
    });

    expect(result.predictions.map((p) => p.pseudo)).toEqual(["ana", "Bob", "Zoé"]);
  });

  it("refuses before the lock with EVENT_NOT_LOCKED", async () => {
    await expect(
      listEventPredictions({ reveal: reveal(false, []), leagues: leagues(null) }).execute({
        eventId: "e1",
      }),
    ).rejects.toEqual(new UseCaseError("EVENT_NOT_LOCKED"));
  });

  it("keeps only the members of my league when I filter on it", async () => {
    const result = await listEventPredictions({
      reveal: reveal(true, all),
      leagues: leagues([
        { userId: "b", pseudo: "Bob", outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" } },
        { userId: "z", pseudo: "Zoé", outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" } },
      ]),
    }).execute({ eventId: "e1", leagueId: "l1" });

    expect(result.predictions.map((p) => p.userId)).toEqual(["b", "z"]);
  });

  it("keeps only the podiums added to my league when I filter on it (#1068)", async () => {
    const result = await listEventPredictions({
      reveal: reveal(true, all),
      leagues: leagues([
        { ...member("b"), countedEvents: ["e1"] },
        { ...member("z"), countedEvents: ["e2"] },
      ]),
    }).execute({ eventId: "e1", leagueId: "l1" });

    expect(result.predictions.map((p) => p.userId)).toEqual(["b"]);
  });

  it("refuses a league I am not in with LEAGUE_NOT_FOUND", async () => {
    await expect(
      listEventPredictions({ reveal: reveal(true, all), leagues: leagues(null) }).execute({
        eventId: "e1",
        leagueId: "l1",
      }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
  });
});

describe("revealFilter", () => {
  it("opens on my first league when I am in one and chose nothing", () => {
    expect(revealFilter(undefined, ["l1", "l2"])).toBe("l1");
  });

  it("opens on all the players when I am in no league", () => {
    expect(revealFilter(undefined, [])).toBeUndefined();
  });

  it("keeps the league or the all players view I chose", () => {
    expect(revealFilter("l2", ["l1", "l2"])).toBe("l2");
    expect(revealFilter("tous", ["l1", "l2"])).toBeUndefined();
  });
});
