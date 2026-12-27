import { describe, expect, it } from "vitest";

import { DEFAULT_CUTOVER } from "@/domain/season";
import { DEFAULT_RULES } from "@/domain/scoring";

import type { EventToScore } from "./compute-event-points";
import type { CompetitionSummary } from "./create-competition";
import { UseCaseError } from "./errors";
import { replayScale } from "./replay-scale";
import type { RankingExclusion } from "./trophies";

const TODAY = "2027-03-01";
const PODIUM = ["a1", "a2", "a3"].map((athleteId, i) => ({ athleteId, rank: i + 1 }));

type FakeEvent = Partial<EventToScore> & { final?: boolean };
type FakeCompetition = Partial<CompetitionSummary> & {
  program: Record<string, FakeEvent>;
};

/** A prediction as « zoe: a1 a2 a3 ». */
const picks = (line: string) => {
  const [userId, podium] = line.split(": ") as [string, string];
  const [first, second, third] = podium.split(" ") as [string, string, string];
  return { userId, first, second, third };
};

const indoor = (program: Record<string, FakeEvent>): FakeCompetition => ({
  slug: "indoor",
  name: "Championnats en salle",
  startsOn: "2027-02-20",
  endsOn: "2027-02-21",
  program,
});

function world(
  competitions: FakeCompetition[],
  options: { isAdmin?: boolean; blocked?: string[]; exclusions?: RankingExclusion[] } = {},
) {
  const isAdmin = options.isAdmin ?? true;
  const loaded: string[] = [];
  const seasonsRead: number[] = [];
  const eventOf = (id: string) => competitions.map((c) => c.program[id]).find(Boolean);
  const replay = replayScale({
    competitions: {
      list: async () =>
        competitions.map((c) => ({ draft: false, ...c }) as unknown as CompetitionSummary),
    },
    points: {
      competitionEvents: async (slug) =>
        Object.entries(competitions.find((c) => c.slug === slug)!.program).map(([eventId, e]) => ({
          eventId,
          final: e.final ?? true,
          startsAt: "2027-02-20T18:00:00.000Z",
          withResult: e.results?.length !== 0,
        })),
      loadEvent: async (eventId) => {
        loaded.push(eventId);
        return {
          lockAt: "2027-02-20T17:00:00.000Z",
          results: PODIUM,
          predictions: [],
          rules: DEFAULT_RULES,
          ...eventOf(eventId),
        };
      },
    },
    players: {
      suspendedForGoodIds: async () => (isAdmin ? (options.blocked ?? []) : "not_admin"),
    },
    trophies: {
      seasonFacts: async (season) => {
        seasonsRead.push(season);
        return {
          witnessId: null,
          competitions: [],
          leagues: [],
          manager: [],
          exclusions: options.exclusions,
        };
      },
    },
    seasons: { cutover: async () => DEFAULT_CUTOVER },
  });
  return {
    loaded,
    seasonsRead,
    run: (rules: Record<string, number>) =>
      replay.execute({
        rules: Object.entries(rules).map(([key, value]) => ({ key, value })),
        today: TODAY,
      }),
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

describe("replayScale", () => {
  it("counts the predictions that would have earned other points, and the average per final", async () => {
    // given two finals, four predictions, one perfect podium
    const w = world([
      indoor({
        f1: { predictions: ["zoe: a1 a2 a3", "leo: a1 a4 a5"].map(picks) },
        f2: { predictions: ["zoe: a4 a5 a6", "leo: a1 a4 a5"].map(picks) },
      }),
    ]);

    // when the perfect podium goes from 3 to 5 points
    const replay = await w.run({ perfect_podium: 5 });

    // then one prediction of four wins 2 points
    expect(replay).toEqual({
      competition: { slug: "indoor", name: "Championnats en salle" },
      predictions: 4,
      changed: 1,
      averageChange: 0.5,
      topPlacesChanged: 0,
    });
  });

  it("replays every final of a long program", async () => {
    const finals = Array.from({ length: 9 }, (_, i) => [
      `f${i}`,
      { predictions: [picks("zoe: a1 a2 a3")] },
    ]);
    const w = world([indoor(Object.fromEntries(finals))]);

    expect(await w.run({ perfect_podium: 5 })).toMatchObject({ predictions: 9, changed: 9 });
  });

  it("counts the places of the top 10 that change hands", async () => {
    // given Zoé ahead of Léo and Mia: 3 points and the winner found, then 3 points, then 1
    const w = world([
      indoor({
        f1: { predictions: ["zoe: a1 a4 a5", "leo: a2 a3 a1", "mia: a4 a1 a5"].map(picks) },
      }),
    ]);

    // when a wrong place is worth 2 points: Léo has 6
    const replay = await w.run({ wrong_place: 2 });

    // then Léo and Zoé swap, Mia stays third
    expect(replay).toMatchObject({ changed: 2, averageChange: 4 / 3, topPlacesChanged: 2 });
  });

  it("replays the odds, the tolerance of the marks and the flair", async () => {
    // given Zoé alone on the winner (2.0 odds) among ten players, with a mark within the tolerance
    const others = Array.from({ length: 9 }, (_, i) => picks(`p${i}: a4 a5 a6`));
    const w = world([
      indoor({
        f1: {
          results: PODIUM.map((l) => ({ ...l, markValue: 10 + l.rank })),
          predictions: [
            { ...picks("zoe: a1 a4 a5"), marks: { first: 11.05, second: null, third: null } },
            ...others,
          ],
          bets: { odds: { proposed: [{ athleteId: "a1", odds: 2 }], other: 5 }, tolerance: 0.1 },
        },
      }),
    ]);

    // when each of the three is worth more: odds × 4 (+2), mark 8 (+3), flair 6 (+4)
    const odds = await w.run({ odds_exact: 4 });
    const mark = await w.run({ mark_exact: 8 });
    const flair = await w.run({ flair_bonus: 6 });

    // then only Zoé wins them
    expect(odds).toMatchObject({ changed: 1, averageChange: 0.2 });
    expect(mark).toMatchObject({ changed: 1, averageChange: 0.3 });
    expect(flair).toMatchObject({ changed: 1, averageChange: 0.4 });
  });

  it("compares with the scale the competition was scored with", async () => {
    const w = world([
      indoor({
        f1: {
          rules: { ...DEFAULT_RULES, perfectPodium: 5 },
          predictions: [picks("zoe: a1 a2 a3")],
        },
      }),
    ]);

    expect(await w.run({ perfect_podium: 5 })).toMatchObject({ predictions: 1, changed: 0 });
  });

  it("takes the last finished competition with results", async () => {
    // given: one older, the last one with results, one finished without any, a draft, one running
    const program = (id: string, results = PODIUM) => ({
      [id]: { results, predictions: [picks("zoe: a1 a2 a3")] },
    });
    const w = world([
      { slug: "older", startsOn: "2027-01-09", endsOn: "2027-01-10", program: program("e1") },
      indoor(program("e2")),
      {
        slug: "no-result",
        startsOn: "2027-02-27",
        endsOn: "2027-02-27",
        program: program("e3", []),
      },
      {
        slug: "draft",
        startsOn: "2027-02-28",
        endsOn: "2027-02-28",
        draft: true,
        program: program("e4"),
      },
      { slug: "running", startsOn: "2027-02-28", endsOn: TODAY, program: program("e5") },
    ]);

    const replay = await w.run({ perfect_podium: 5 });

    expect(replay?.competition.slug).toBe("indoor");
    expect(w.loaded).toEqual(["e2"]);
  });

  it("goes back to the competition before when the last one has no final to score", async () => {
    // given a last competition with the result of a heat and a podium with a gap
    const w = world([
      {
        slug: "heats-only",
        startsOn: "2027-02-27",
        endsOn: "2027-02-27",
        program: {
          heat: { final: false, predictions: [picks("zoe: a1 a2 a3")] },
          gap: { results: [PODIUM[0]!, PODIUM[2]!], predictions: [picks("zoe: a1 a2 a3")] },
        },
      },
      indoor({ f1: { predictions: [picks("zoe: a1 a2 a3")] } }),
    ]);

    const replay = await w.run({ perfect_podium: 5 });

    expect(replay).toMatchObject({ competition: { slug: "indoor" }, predictions: 1 });
    expect(w.loaded).not.toContain("heat");
  });

  it("replays a final with two ranked athletes (#2382)", async () => {
    // given half a podium, scored without the perfect podium bonus
    const w = world([
      indoor({ f1: { results: PODIUM.slice(0, 2), predictions: [picks("zoe: a1 a2 a3")] } }),
    ]);

    const replay = await w.run({ exact_slot: 5 });

    // then the final counts: 2 × 5 instead of 2 × 3
    expect(replay).toMatchObject({ competition: { slug: "indoor" }, predictions: 1, changed: 1 });
  });

  it("leaves blocked and excluded players out of the top 10, as the ranking does", async () => {
    // given Léo, who would pass Zoé, blocked; then excluded from the general ranking of 2026-27
    const program = { f1: { predictions: ["zoe: a1 a4 a5", "leo: a2 a3 a1"].map(picks) } };
    const blocked = world([indoor(program)], { blocked: ["leo"] });
    const excluded = world([indoor(program)], {
      exclusions: [{ userId: "leo", leagueId: null }],
    });
    const ofLeague = world([indoor(program)], {
      exclusions: [{ userId: "leo", leagueId: "friends" }],
    });

    // then no place changes; an exclusion from a league's ranking only counts there
    expect(await blocked.run({ wrong_place: 2 })).toMatchObject({ topPlacesChanged: 0 });
    expect(await excluded.run({ wrong_place: 2 })).toMatchObject({ topPlacesChanged: 0 });
    expect(await ofLeague.run({ wrong_place: 2 })).toMatchObject({ topPlacesChanged: 2 });
    expect(excluded.seasonsRead).toEqual([2027]);
  });

  it("answers nothing when no competition is finished, or none has a result", async () => {
    expect(await world([]).run({ perfect_podium: 5 })).toBeNull();
    const w = world([indoor({ f1: { results: [] } })]);
    expect(await w.run({ perfect_podium: 5 })).toBeNull();
  });

  it("answers zeros for a competition nobody predicted", async () => {
    const w = world([indoor({ f1: {} })]);

    expect(await w.run({ perfect_podium: 5 })).toMatchObject({
      predictions: 0,
      changed: 0,
      averageChange: 0,
      topPlacesChanged: 0,
    });
  });

  it("refuses anyone but an admin before reading a prediction", async () => {
    const w = world([indoor({ f1: { predictions: [picks("zoe: a1 a2 a3")] } })], {
      isAdmin: false,
    });

    expect(await codeOf(w.run({ perfect_podium: 5 }))).toBe("NOT_ADMIN");
    expect(w.loaded).toEqual([]);
  });

  it("refuses a value out of bounds and an unknown rule", async () => {
    const w = world([indoor({ f1: {} })]);

    expect(await codeOf(w.run({ exact_slot: -1 }))).toBe("SCORING_RULE_INVALID");
    expect(await codeOf(w.run({ flair_threshold: 1.5 }))).toBe("SCORING_RULE_INVALID");
    expect(await codeOf(w.run({ joker_double: 2 }))).toBe("SCORING_RULE_UNKNOWN");
  });
});
