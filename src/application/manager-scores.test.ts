import { describe, expect, it } from "vitest";

import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";
import type { ManagerBonus } from "@/domain/manager-rules";
import type { CompetitionPerformance, ScoringLineup } from "@/domain/manager-score";
import { worldAthleticsPoints } from "@/domain/world-athletics-points";

import { UseCaseError } from "./errors";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import type { ManagerLeagueFile, ManagerLeagueRepository } from "./manager-leagues";
import type { LineupCompetition, ManagerLineupRepository } from "./manager-lineup";
import {
  computeManagerScores,
  getMyManagerScore,
  type ManagerScoreLine,
  type ManagerScoreRepository,
  type ManagerScoringSheet,
} from "./manager-scores";

const bonuses: Record<ManagerBonus, number> = {
  first: 50,
  second: 30,
  third: 20,
  personal_best: 20,
  season_best: 10,
  national_record: 40,
  area_record: 60,
  world_record: 100,
};

/** A match sheet of starters on the 100 m, without a substitute. */
const starters = (...ids: string[]): ScoringLineup => ({
  starters: ids.map((athleteId) => ({
    athleteId,
    family: "sprint",
    discipline: "100 m",
    substituteId: null,
    threshold: null,
  })),
  bench: [],
});

const LOCK = "2026-07-10T16:00:00Z";
const run = (athleteId: string, mark: string, extra: Partial<CompetitionPerformance> = {}) =>
  ({
    athleteId,
    discipline: "100 m",
    sex: "F",
    unit: "time",
    round: "final",
    status: "ok",
    place: null,
    mark,
    records: [],
    ...extra,
  }) satisfies CompetitionPerformance;

/**
 * One competition, one league of two participants: Zoé lined up two athletes (or `lineup`), Max
 * none; Alice wins with a personal best, Berthe does not finish, Chloé runs 11.20.
 */
function world(lineup: ScoringLineup = starters("a1", "a2")) {
  const sheet: ManagerScoringSheet = {
    competitionId: "meeting-id",
    lockAt: LOCK,
    indoor: false,
    participants: [
      { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup },
      { leagueId: "L", userId: "max", bonuses, tablesDivisor: 10, lineup: null },
    ],
    performances: [
      run("a1", "10.90", { place: 1, records: ["pb"] }),
      run("a2", "", { status: "dnf", mark: null }),
      run("a3", "11.20"),
    ],
  };
  const names: Record<string, string> = {
    a1: "Alice Fictive",
    a2: "Berthe Démo",
    a3: "Chloé Exemple",
    a4: "Diane Essai",
  };
  let stored: ManagerScoreLine[] = [];
  const scores = (who: { isAdmin: boolean; userId?: string }): ManagerScoreRepository => ({
    season: async () => [],
    sheet: async (slug) =>
      who.isAdmin ? (slug === "meeting" ? structuredClone(sheet) : null) : "not_admin",
    replace: async (_, lines) => {
      if (!who.isAdmin) return "not_admin";
      stored = lines;
      return "saved";
    },
    mine: async (leagueId) => {
      if (leagueId !== "L" || !["zoe", "max"].includes(who.userId ?? "")) return "not_member";
      const line = stored.find((l) => l.userId === who.userId);
      if (!line) return null;
      return { ...line, athletes: line.athletes.map((a) => ({ ...a, name: names[a.athleteId]! })) };
    },
  });
  const competition: LineupCompetition = {
    competitionId: "meeting-id",
    slug: "meeting",
    name: "Meeting Fictif",
    startsOn: "2026-07-10",
    lockAt: LOCK,
    entered: [],
    lineup: null,
  };
  const lineups: ManagerLineupRepository = {
    mine: async (leagueId) => (leagueId === "L" ? [competition] : "not_member"),
    sheet: async () => ({
      disciplines: {},
      sheet: {
        starters: lineup.starters.map(({ athleteId, substituteId }) => ({
          athleteId,
          substituteId,
        })),
        bench: lineup.bench.map(({ athleteId }) => ({ athleteId })),
      },
    }),
    save: async () => "saved",
  };
  const catalogue: ManagerCatalogueRepository = {
    list: async (leagueId) =>
      leagueId === "L"
        ? Object.entries(names).map(([athleteId, name]) => ({
            athleteId,
            slug: athleteId,
            name,
            countryCode: "FRA",
            sex: "F" as const,
            discipline: "100 m",
            family: "sprint" as const,
            pb: null,
            sb: null,
            price: 10,
            available: false,
            races: 0,
            scheduled: 0,
          }))
        : "not_member",
  };
  const managerLeagues: Pick<ManagerLeagueRepository, "find"> = {
    find: async (id) =>
      id === "L" ? ({ id, rules: { tablesDivisor: 10 } } as unknown as ManagerLeagueFile) : null,
  };
  /** What « Mes points » needs, as the player signed in. */
  const reader = (userId: string, own: ManagerLineupRepository = lineups) => ({
    lineups: own,
    scores: scores({ isAdmin: false, userId }),
    catalogue,
    managerLeagues,
  });
  return { sheet, scores, lineups, reader, stored: () => stored };
}

const after = () => new Date("2026-07-11T08:00:00Z");
/** 10.90 on the 100 m, the tables divided by 10. */
const points = Math.floor(worldAthleticsPoints("100 m", "F", 10.9)! / 10);

describe("computeManagerScores", () => {
  it("scores every participant of the competition once the admin runs the computation", async () => {
    // Given the performances entered after the start of the competition
    const w = world();

    // When the admin runs the computation
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    // Then Zoé gets her athletes' points (the tables divided by 10) and their bonuses; Max gets 0
    const [zoe, max] = w.stored();
    expect(zoe).toMatchObject({
      leagueId: "L",
      userId: "zoe",
      linedUp: true,
      hungarian: points,
      bonus: 70,
      total: points + 70,
    });
    expect(zoe!.athletes.map((a) => [a.athleteId, a.total])).toEqual([
      ["a1", points + 70],
      ["a2", 0],
    ]);
    expect(max).toMatchObject({ userId: "max", linedUp: false, total: 0 });
  });

  it("replaces the scores when run again after a corrected result", async () => {
    const w = world();
    const compute = computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after });
    await compute.execute({ competitionSlug: "meeting" });

    w.sheet.performances[0] = run("a1", "10.90");
    await compute.execute({ competitionSlug: "meeting" });

    expect(w.stored()).toHaveLength(2);
    expect(w.stored()[0]!.total).toBe(points);
  });

  it("scores an indoor competition with the short-track tables", async () => {
    // Given an indoor competition where Zoé's athlete ran a 60 m
    const w = world();
    w.sheet.indoor = true;
    w.sheet.performances[0] = run("a1", "7.10", { discipline: "60 m" });
    w.sheet.participants[0]!.lineup!.starters[0]!.discipline = "60 m";

    // When the admin runs the computation
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    // Then the 60 m is worth its indoor table, divided by 10
    const sixty = Math.floor(worldAthleticsPoints("60 m", "F", 7.1, true)! / 10);
    expect(sixty).toBeGreaterThan(0);
    expect(w.stored()[0]!.hungarian).toBe(sixty);
  });

  it("counts the jokers of a head-to-head in both scores", async () => {
    // Given Zoé at home against Max: she makes Alice her captain, he lines up Chloé and plays a
    // false start on Alice
    const w = world();
    const [zoe, max] = w.sheet.participants;
    zoe!.joker = { kind: "captain", athleteId: "a1" };
    max!.lineup = starters("a3");
    max!.joker = { kind: "false_start", athleteId: "a1" };
    w.sheet.duels = [{ leagueId: "L", homeId: "zoe", awayId: "max" }];

    // When the admin runs the computation
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    // Then Alice's doubled points are halved again; both sides see both jokers
    const alice = points + 70;
    const [zoeLine, maxLine] = w.stored();
    expect(zoeLine).toMatchObject({ hungarian: points, bonus: 70, jokers: 0, total: alice });
    expect(zoeLine!.jokerEffects).toEqual([
      { kind: "captain", by: "me", athleteId: "a1", points: alice },
      { kind: "false_start", by: "opponent", athleteId: "a1", points: -alice },
    ]);
    expect(maxLine!.jokerEffects).toEqual([
      { kind: "false_start", by: "me", athleteId: "a1", points: -alice },
    ]);
  });

  it("counts the jokers with the values of the competition, the same when computed again", async () => {
    // Given Zoé made Alice her captain, in a competition where the captain counts × 3
    const w = world();
    w.sheet.participants[0]!.joker = { kind: "captain", athleteId: "a1" };
    w.sheet.duels = [{ leagueId: "L", homeId: "zoe", awayId: "max" }];
    w.sheet.jokerValues = { ...DEFAULT_JOKER_VALUES, captain: 3 };
    const compute = computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after });

    // When the admin computes the points twice
    await compute.execute({ competitionSlug: "meeting" });
    const first = w.stored();
    await compute.execute({ competitionSlug: "meeting" });

    // Then Alice counts three times, once and for all
    expect(first[0]).toMatchObject({ jokers: 2 * (points + 70), total: 3 * (points + 70) });
    expect(w.stored()).toEqual(first);
  });

  it("counts the joker played against the empty place of a player who left (#2954)", async () => {
    // Given Zoé, Alice her captain, meets a place no participant holds any more
    const w = world();
    w.sheet.participants = [w.sheet.participants[0]!];
    w.sheet.participants[0]!.joker = { kind: "captain", athleteId: "a1" };
    w.sheet.duels = [{ leagueId: "L", homeId: "gone", awayId: "zoe" }];

    // When the admin runs the computation
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    // Then Alice counts twice, and the empty place gets no line
    expect(w.stored()).toHaveLength(1);
    expect(w.stored()[0]).toMatchObject({ userId: "zoe", total: 2 * (points + 70) });
  });

  it("ignores a joker outside a head-to-head and counts the 9th starter of the extended bench", async () => {
    const w = world(starters("a2"));
    const zoe = w.sheet.participants[0]!;
    zoe.joker = { kind: "extended_bench", athleteId: "a1", family: "sprint", discipline: "100 m" };

    // A bonus matchday: no head-to-head, the joker does nothing
    const compute = computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after });
    await compute.execute({ competitionSlug: "meeting" });
    expect(w.stored()[0]).toMatchObject({ total: 0 });
    expect(w.stored()[0]!.jokers).toBeUndefined();

    // A head-to-head: Alice counts as a 9th starter
    w.sheet.duels = [{ leagueId: "L", homeId: "max", awayId: "zoe" }];
    await compute.execute({ competitionSlug: "meeting" });
    expect(w.stored()[0]).toMatchObject({ total: points + 70, jokers: 0 });
  });

  it("stores nothing when no Manager league plays the competition", async () => {
    const w = world();
    w.sheet.participants = [];
    let written = false;
    const scores = w.scores({ isAdmin: true });

    const lines = await computeManagerScores({
      scores: { ...scores, replace: async () => ((written = true), "saved") },
      now: after,
    }).execute({ competitionSlug: "meeting" });

    expect(lines).toEqual([]);
    expect(written).toBe(false);
  });

  it("refuses to compute before the competition has started", async () => {
    const w = world();
    const before = () => new Date("2026-07-10T15:00:00Z");

    await expect(
      computeManagerScores({ scores: w.scores({ isAdmin: true }), now: before }).execute({
        competitionSlug: "meeting",
      }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_STARTED"));
    expect(w.stored()).toEqual([]);
  });

  it("refuses a player who is not admin", async () => {
    const w = world();
    await expect(
      computeManagerScores({ scores: w.scores({ isAdmin: false }), now: after }).execute({
        competitionSlug: "meeting",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("tells an unknown competition", async () => {
    const w = world();
    await expect(
      computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
        competitionSlug: "nope",
      }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_FOUND"));
  });
});

describe("getMyManagerScore", () => {
  it("shows no score before the admin computes it", async () => {
    const w = world();
    const mine = await getMyManagerScore(w.reader("zoe")).execute({
      leagueId: "L",
      slug: "meeting",
    });

    expect(mine).toEqual({
      slug: "meeting",
      name: "Meeting Fictif",
      lockAt: LOCK,
      carriedFrom: null,
      divisor: 10,
      score: null,
      bench: { replaced: [], unused: [] },
    });
  });

  it("says which competition a forgotten lineup was carried over from", async () => {
    // Given Zoé forgot her lineup: the one of the previous meeting was carried over at the lock
    const w = world();
    const lineups: ManagerLineupRepository = {
      ...w.lineups,
      mine: async () => [
        {
          competitionId: "meeting-id",
          slug: "meeting",
          name: "Meeting Fictif",
          startsOn: "2026-07-10",
          lockAt: LOCK,
          entered: ["a1"],
          lineup: ["a1"],
          carriedFrom: "Meeting Précédent",
        },
      ],
    };

    // When she opens « Mes points »
    const mine = await getMyManagerScore(w.reader("zoe", lineups)).execute({
      leagueId: "L",
      slug: "meeting",
    });

    // Then the page can say where her lineup comes from
    expect(mine.carriedFrom).toBe("Meeting Précédent");
  });

  it("shows the participant's points with the name of each athlete", async () => {
    const w = world();
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    const mine = await getMyManagerScore(w.reader("zoe")).execute({
      leagueId: "L",
      slug: "meeting",
    });

    expect(mine.score?.total).toBe(points + 70);
    expect(mine.score?.athletes.map((a) => a.name)).toEqual(["Alice Fictive", "Berthe Démo"]);
    expect(mine.divisor).toBe(10);
    expect(mine.bench).toEqual({ replaced: [], unused: [] });
  });

  it("tells who came in for whom and who stayed on the bench (#1036)", async () => {
    // Given Berthe did not finish: Chloé, her designated substitute, came in; Diane stayed out
    const lineup: ScoringLineup = {
      starters: [
        { ...starters("a1").starters[0]! },
        { ...starters("a2").starters[0]!, substituteId: "a3" },
      ],
      bench: [
        { athleteId: "a3", family: "sprint", discipline: "100 m" },
        { athleteId: "a4", family: "sprint", discipline: "100 m" },
      ],
    };
    const w = world(lineup);
    await computeManagerScores({ scores: w.scores({ isAdmin: true }), now: after }).execute({
      competitionSlug: "meeting",
    });

    // When Zoé opens « Mes points »
    const mine = await getMyManagerScore(w.reader("zoe")).execute({
      leagueId: "L",
      slug: "meeting",
    });

    // Then Chloé counts in Berthe's place, Berthe sits on the bench with why, Diane too
    const chloe = Math.floor(worldAthleticsPoints("100 m", "F", 11.2)! / 10);
    expect(mine.score?.total).toBe(points + 70 + chloe);
    expect(mine.score?.athletes[1]).toMatchObject({
      name: "Chloé Exemple",
      starterName: "Berthe Démo",
      total: chloe,
    });
    expect(mine.bench).toEqual({
      replaced: [
        {
          athleteId: "a2",
          name: "Berthe Démo",
          countryCode: "FRA",
          reason: "forfeit",
          mark: null,
          status: "dnf",
          substituteName: "Chloé Exemple",
        },
      ],
      unused: [{ athleteId: "a4", name: "Diane Essai", countryCode: "FRA" }],
    });
  });

  it("does not show a league the player is not in, nor a competition it does not play", async () => {
    const w = world();
    const ports = w.reader("zoe");

    await expect(
      getMyManagerScore(ports).execute({ leagueId: "other", slug: "meeting" }),
    ).rejects.toEqual(new UseCaseError("LEAGUE_NOT_FOUND"));
    await expect(
      getMyManagerScore(ports).execute({ leagueId: "L", slug: "other" }),
    ).rejects.toEqual(new UseCaseError("COMPETITION_NOT_FOUND"));
  });
});
