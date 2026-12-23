import { describe, expect, it } from "vitest";

import { DEFAULT_RULES, type ScoringRules } from "@/domain/scoring";

import type {
  CompetitionScoringEvent,
  EventToScore,
  PointsRepository,
  ScoreLine,
} from "./compute-event-points";
import { UseCaseError } from "./errors";
import type { LeagueMomentRepository } from "./league-moments";
import type { ManagerScoreRepository } from "./manager-scores";
import type { RankingRepository } from "./rankings";
import { recomputeCompetition } from "./recompute-competition";

const NOW = () => new Date("2026-08-16T22:00:00Z");
const LOCK = "2026-08-10T18:00:00Z";
const PODIUM = [
  { athleteId: "a1", rank: 1 },
  { athleteId: "a2", rank: 2 },
  { athleteId: "a3", rank: 3 },
];

/**
 * The events of the « europe » competition: two finals with a result (the later one listed
 * first), a heat with a result, a final still without one. One player predicted every event.
 */
const EVENTS: CompetitionScoringEvent[] = [
  { eventId: "final-late", final: true, startsAt: "2026-08-12T19:00:00Z", withResult: true },
  { eventId: "heat", final: false, startsAt: "2026-08-10T10:00:00Z", withResult: true },
  { eventId: "final-early", final: true, startsAt: "2026-08-11T19:00:00Z", withResult: true },
  { eventId: "final-coming", final: true, startsAt: "2026-08-16T19:00:00Z", withResult: false },
];

function world(options: { isAdmin?: boolean; managerPlayers?: number } = {}) {
  const isAdmin = options.isAdmin ?? true;
  let rules: ScoringRules = DEFAULT_RULES;
  const stored = new Map<string, ScoreLine[]>();
  const calls: string[] = [];

  const points: PointsRepository = {
    loadEvent: async (eventId): Promise<EventToScore | null> => ({
      lockAt: LOCK,
      results: EVENTS.find((e) => e.eventId === eventId)?.withResult ? PODIUM : [],
      predictions: [{ userId: "zoe", first: "a1", second: "a2", third: "a3" }],
      rules,
    }),
    findEventScores: async (eventId) => stored.get(eventId) ?? [],
    progress: async () => ({ withResult: [], scored: [] }),
    competitionEvents: async (slug) => (slug === "europe" ? structuredClone(EVENTS) : []),
    listMine: async () => [],
    replaceEventScores: async (eventId, lines) => {
      if (!isAdmin) return "not_admin";
      calls.push(eventId);
      stored.set(eventId, structuredClone(lines));
      return "saved";
    },
  };
  const scores: ManagerScoreRepository = {
    season: async () => [],
    sheet: async (slug) => {
      if (!isAdmin) return "not_admin";
      if (slug !== "europe") return null;
      calls.push("manager");
      return {
        competitionId: "europe-id",
        lockAt: LOCK,
        indoor: false,
        participants: [],
        performances: [],
      };
    },
    replace: async () => "saved",
    mine: async () => null,
  };
  const moments: LeagueMomentRepository = {
    leaguesOf: async () => {
      calls.push("moments");
      return [];
    },
    publish: async () => 0,
    feed: async () => [],
  };
  const ranking: RankingRepository = { competitionLines: async () => [] };

  return {
    ports: { points, scores, moments, ranking, now: NOW },
    calls,
    pointsOf: (eventId: string) => stored.get(eventId)?.[0]?.points,
    changeScale: (change: Partial<ScoringRules>) => (rules = { ...rules, ...change }),
  };
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

describe("recomputeCompetition", () => {
  it("recomputes every final with a result in running order, then the Manager once", async () => {
    const w = world();

    const done = await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });

    expect(done).toEqual({ finals: 2 });
    expect(w.calls).toEqual(["final-early", "final-late", "manager", "moments"]);
  });

  it("ignores the heats and the finals still without a result", async () => {
    const w = world();

    await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });

    expect(w.pointsOf("heat")).toBeUndefined();
    expect(w.pointsOf("final-coming")).toBeUndefined();
  });

  it("gives every final the new scale after a change", async () => {
    const w = world();
    await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });
    const before = w.pointsOf("final-early")!;

    w.changeScale({ perfectPodium: DEFAULT_RULES.perfectPodium + 5 });
    await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });

    expect(w.pointsOf("final-early")).toBe(before + 5);
    expect(w.pointsOf("final-late")).toBe(before + 5);
  });

  it("changes nothing when it runs twice", async () => {
    const w = world();
    await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });
    const first = [w.pointsOf("final-early"), w.pointsOf("final-late")];

    await recomputeCompetition(w.ports).execute({ competitionSlug: "europe" });

    expect([w.pointsOf("final-early"), w.pointsOf("final-late")]).toEqual(first);
  });

  it("refuses a player who is not admin", async () => {
    const w = world({ isAdmin: false });

    expect(await codeOf(recomputeCompetition(w.ports).execute({ competitionSlug: "europe" }))).toBe(
      "NOT_ADMIN",
    );
  });

  it("refuses an unknown competition", async () => {
    const w = world();

    expect(await codeOf(recomputeCompetition(w.ports).execute({ competitionSlug: "nope" }))).toBe(
      "COMPETITION_NOT_FOUND",
    );
  });
});
