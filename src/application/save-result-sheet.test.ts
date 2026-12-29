import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { duelOutcome } from "@/domain/manager-championship";
import { parseMark } from "@/domain/discipline";
import type { ManagerBonus } from "@/domain/manager-rules";
import type { ScoringLineup } from "@/domain/manager-score";
import { podiumFromPerformances, type Performance } from "@/domain/performance";
import {
  DEFAULT_RULES,
  flairContext,
  scorePrediction,
  type ScoringPrediction,
} from "@/domain/scoring";
import { worldAthleticsPoints } from "@/domain/world-athletics-points";

import type { KnownRecord } from "@/domain/record-gap";
import type { Podium } from "@/domain/podium-draft";

import type { PointsRepository, ScoreLine } from "./compute-event-points";
import {
  getPerformanceSheet,
  type PerformanceRepository,
  type PlaceScoring,
} from "./enter-performances";
import { UseCaseError } from "./errors";
import type { FrenchTrackRepository } from "./frenchtrack";
import type { LeagueMomentRepository } from "./league-moments";
import type {
  ManagerScoreLine,
  ManagerScoreRepository,
  ScoringParticipant,
} from "./manager-scores";
import type { RankingRepository } from "./rankings";
import {
  previewResultSheet,
  recomputeResultSheet,
  saveResultSheet,
  sheetSummary,
} from "./save-result-sheet";

const NOW = () => new Date("2026-07-10T20:00:00Z");
const LOCK = "2026-07-10T18:00:00Z";
const EVENT = "final-100";
const START_LIST = ["a1", "a2", "a3", "a4", "a5", "a6"];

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

type Pick = ScoringPrediction & { userId: string };
const pick = (userId: string, first: string, second: string, third: string) =>
  ({ userId, first, second, third }) satisfies Pick;

/**
 * One women's 100 m final of the « meeting » competition, and the fakes of the three ports sharing
 * their state as the database does: the podium is drawn from the sheet, the Manager reads the
 * performances stored.
 */
function world(
  options: {
    predictions?: Pick[];
    participants?: ScoringParticipant[];
    /** « Battez FrenchTrack » (#674): FrenchTrack's podium on the event. */
    frenchTrack?: Podium;
    /** The PB and SB the athletes already have (#2396). */
    known?: KnownRecord[];
    /** The Manager seasons already over on the competition (#3012). */
    finishedSeasons?: number;
    /** The games that play the event besides the Manager leagues (#3027). */
    scoring?: Partial<PlaceScoring>;
  } = {},
) {
  const predictions = options.predictions ?? [];
  let frenchTrackPoints: number | null = null;
  const participants = options.participants ?? [];
  const sheets = new Map<string, Performance[]>();
  const eventScores = new Map<string, ScoreLine[]>();
  let managerScores: ManagerScoreLine[] = [];
  const calls: string[] = [];

  const session = (isAdmin: boolean) => {
    const performances: PerformanceRepository = {
      find: async (eventId) => structuredClone(sheets.get(eventId) ?? []),
      linedUp: async () => {
        if (!isAdmin) return "not_admin";
        const lineups = participants.flatMap(
          (p) => p.lineup?.starters.map((s) => s.athleteId) ?? [],
        );
        return START_LIST.filter((id) => lineups.includes(id));
      },
      placeScoring: async () => ({
        individualFinal: true,
        express: false,
        nationalTeam: false,
        ...options.scoring,
      }),
      finishedSeasons: async () => options.finishedSeasons ?? 0,
      knownRecords: async () => ({ day: "2026-07-10", records: options.known ?? [] }),
      replace: async (eventId, lines) => {
        if (!isAdmin) return "not_admin";
        if (!lines.every((l) => START_LIST.includes(l.athleteId))) return "athlete_not_in_event";
        calls.push("sheet");
        sheets.set(eventId, structuredClone(lines));
        return "saved";
      },
    };
    const points: PointsRepository = {
      loadEvent: async (eventId) => ({
        lockAt: LOCK,
        // As the database: the official podium is drawn from the sheet, its marks read as numbers.
        results: podiumFromPerformances(sheets.get(eventId) ?? []).map(({ mark, ...line }) => {
          const markValue = mark ? parseMark(mark, "time") : null;
          return markValue !== null ? { ...line, markValue } : line;
        }),
        predictions,
        rules: DEFAULT_RULES,
      }),
      findEventScores: async (eventId) => eventScores.get(eventId) ?? [],
      progress: async () => ({ withResult: [], scored: [] }),
      competitionEvents: async () => [],
      listMine: async () => [],
      replaceEventScores: async (eventId, lines) => {
        if (!isAdmin) return "not_admin";
        calls.push("predictions");
        eventScores.set(eventId, structuredClone(lines));
        return "saved";
      },
    };
    const scores: ManagerScoreRepository = {
      season: async () => [],
      sheet: async (slug) => {
        if (!isAdmin) return "not_admin";
        if (slug !== "meeting") return null;
        return {
          competitionId: "meeting-id",
          lockAt: LOCK,
          indoor: false,
          participants: structuredClone(participants),
          performances: [...sheets.values()].flat().map((p) => ({
            ...p,
            discipline: "100 m",
            sex: "F" as const,
            unit: "time" as const,
            round: "final",
          })),
        };
      },
      replace: async (_, lines) => {
        if (!isAdmin) return "not_admin";
        calls.push("manager");
        managerScores = structuredClone(lines);
        return "saved";
      },
      mine: async () => null,
    };
    // The leagues' moments are published from the prediction points stored (#671).
    const moments: LeagueMomentRepository = {
      leaguesOf: async () => {
        if (!isAdmin) return "not_admin";
        calls.push("moments");
        return [];
      },
      publish: async () => 0,
      feed: async () => [],
    };
    const ranking: RankingRepository = { competitionLines: async () => [] };
    // Only what the sheet reads and writes of a challenge.
    const frenchTrack = {
      challenge: async () =>
        options.frenchTrack
          ? { locked: true, podium: options.frenchTrack, points: null, mine: null, scores: [] }
          : null,
      saveScore: async (_: string, points: number) => {
        if (!isAdmin) return "not_admin" as const;
        calls.push("frenchtrack");
        frenchTrackPoints = points;
        return "saved" as const;
      },
    } as unknown as FrenchTrackRepository;
    return { performances, points, scores, moments, ranking, frenchTrack, now: NOW };
  };

  return {
    admin: session(true),
    player: session(false),
    calls,
    sheet: () => sheets.get(EVENT) ?? [],
    frenchTrackPoints: () => frenchTrackPoints,
    eventPoints: (userId: string) =>
      eventScores.get(EVENT)?.find((l) => l.userId === userId)?.points,
    manager: (userId: string) => managerScores.find((l) => l.userId === userId),
  };
}

const ok = (athleteId: string, place: number | null, mark: string | null = null): Performance => ({
  athleteId,
  status: "ok",
  place,
  mark,
  records: [],
});

const dnf = (athleteId: string): Performance => ({
  athleteId,
  status: "dnf",
  place: null,
  mark: null,
  records: [],
});

const save = (ports: ReturnType<typeof world>["admin"], lines: Performance[], final = true) =>
  saveResultSheet(ports).execute({
    eventId: EVENT,
    competitionSlug: "meeting",
    final,
    unit: "time",
    lines,
  });

const podium = [ok("a1", 1), ok("a2", 2), ok("a3", 3)];

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return "no error";
  } catch (error) {
    return error instanceof UseCaseError ? error.code : String(error);
  }
};

/** A women's 100 m in the Manager: the tables divided by 10. */
const tables = (mark: number) => Math.floor(worldAthleticsPoints("100 m", "F", mark)! / 10);

describe("saveResultSheet", () => {
  it("scores the predictions and the Manager from one sheet, with no other call", async () => {
    // Given a final predicted by Zoé and Max, who both play a Manager league on the competition
    const w = world({
      predictions: [pick("zoe", "a1", "a2", "a3"), pick("max", "a4", "a5", "a6")],
      participants: [
        { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup: starters("a1", "a4") },
        { leagueId: "L", userId: "max", bonuses, tablesDivisor: 10, lineup: starters("a2") },
      ],
    });

    // When the admin saves the sheet: podium with marks, a personal best, a DNF
    await save(w.admin, [
      { ...ok("a1", 1, "10.90"), records: ["pb"] },
      ok("a2", 2, "11.00"),
      ok("a3", 3, "11.10"),
      { athleteId: "a4", status: "dnf", place: null, mark: null, records: [] },
    ]);

    // Then the prediction points come first, then the Manager scores, without them (#1031), then
    // the moments of the leagues
    expect(w.calls).toEqual(["sheet", "predictions", "manager", "moments"]);
    expect(w.eventPoints("zoe")).toBe(12);
    expect(w.eventPoints("max")).toBe(0);
    const winner = tables(10.9);
    expect(w.manager("zoe")).toMatchObject({ hungarian: winner, bonus: 70 });
    expect(w.manager("zoe")!.total).toBe(winner + 70);
    expect(w.manager("max")!.total).toBe(tables(11) + 30);
  });

  it("changes the Manager score and the head-to-head when a mark is corrected", async () => {
    // Given Zoé's athlete ahead of Max's on the first sheet
    const w = world({
      participants: [
        { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup: starters("a3") },
        { leagueId: "L", userId: "max", bonuses, tablesDivisor: 10, lineup: starters("a4") },
      ],
    });
    await save(w.admin, [...podium.slice(0, 2), ok("a3", 3, "10.80"), ok("a4", 4, "11.50")]);
    expect(duelOutcome(w.manager("zoe")!.total, w.manager("max")!.total).outcome).toBe("win");

    // When the admin corrects Zoé's athlete's mark
    await save(w.admin, [...podium.slice(0, 2), ok("a3", 3, "12.90"), ok("a4", 4, "11.50")]);

    // Then her score drops and she loses the head-to-head
    expect(w.manager("zoe")!.total).toBe(tables(12.9) + 20);
    expect(duelOutcome(w.manager("zoe")!.total, w.manager("max")!.total).outcome).toBe("loss");
  });

  it("only needs the podium when no Manager league plays the competition", async () => {
    // Given a final nobody plays in the Manager
    const w = world({ predictions: [pick("zoe", "a1", "a2", "a3")] });
    const sheet = await getPerformanceSheet(w.admin).execute({
      eventId: EVENT,
      competitionSlug: "meeting",
    });
    expect(sheet).toMatchObject({ manager: false, linedUp: [], missing: [], places: null });

    // When the admin enters places 1 to 3 only, without marks
    const saved = await save(w.admin, podium);

    // Then the predictions are scored and no Manager score is stored
    expect(w.eventPoints("zoe")).toBe(12);
    expect(saved.manager).toEqual([]);
    expect(w.calls).toEqual(["sheet", "predictions", "moments"]);
  });

  it("tells the sheet a Manager league plays the competition, and who is lined up", async () => {
    const w = world({
      participants: [
        { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup: starters("a5", "a2") },
      ],
    });
    await save(w.admin, podium);

    const sheet = await getPerformanceSheet(w.admin).execute({
      eventId: EVENT,
      competitionSlug: "meeting",
    });

    expect(sheet).toMatchObject({ manager: true, linedUp: ["a2", "a5"], missing: ["a5"] });
  });

  describe("the places the sheet asks for", () => {
    const zoe = {
      leagueId: "L",
      userId: "zoe",
      bonuses,
      tablesDivisor: 10,
      lineup: starters("a1"),
    };
    const placesOf = async (options: Parameters<typeof world>[0]) =>
      (
        await getPerformanceSheet(world(options).admin).execute({
          eventId: EVENT,
          competitionSlug: "meeting",
        })
      ).places;

    it("are the first six on a Manager express evening without any Manager league", async () => {
      expect(await placesOf({ scoring: { express: true } })).toEqual({
        games: ["manager_express"],
        places: 6,
      });
    });

    it("are the first six when a Manager league plays the final", async () => {
      expect(await placesOf({ participants: [zoe] })).toEqual({ games: ["manager"], places: 6 });
    });

    it("are the first eight when « Ma sélection » plays the final with other games", async () => {
      expect(
        await placesOf({ participants: [zoe], scoring: { express: true, nationalTeam: true } }),
      ).toEqual({ games: ["national_team"], places: 8 });
    });

    it("are the podium only on a heat or a relay, which no game of athletes scores by place", async () => {
      expect(
        await placesOf({
          participants: [zoe],
          scoring: { individualFinal: false, nationalTeam: true },
        }),
      ).toBeNull();
    });
  });

  it("gives no prediction points on a heat, and still scores the Manager", async () => {
    const w = world({
      predictions: [pick("zoe", "a1", "a2", "a3")],
      participants: [
        { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup: starters("a1") },
      ],
    });

    const saved = await save(w.admin, podium, false);

    expect(saved.predictions).toBeNull();
    expect(w.calls).toEqual(["sheet", "manager"]);
  });

  it("scores the places taken when one or two athletes are ranked (#2382)", async () => {
    // Given a final predicted right by Zoé
    const w = world({ predictions: [pick("zoe", "a1", "a2", "a3")] });

    // When the admin sends two ranked athletes, then corrects the sheet to one
    await save(w.admin, [ok("a1", 1), ok("a2", 2), dnf("a3")]);
    expect(w.eventPoints("zoe")).toBe(6);
    await save(w.admin, [ok("a1", 1), dnf("a2"), dnf("a3")]);

    // Then the empty places earn nothing
    expect(w.eventPoints("zoe")).toBe(3);
  });

  it("refuses a sheet with nobody ranked and saves nothing: a final is cancelled instead (#2382)", async () => {
    const w = world();

    expect(await codeOf(save(w.admin, [dnf("a1"), dnf("a2")]))).toBe("RESULT_NOBODY_RANKED");
    expect(await codeOf(save(w.admin, []))).toBe("RESULT_NOBODY_RANKED");
    // A heat is not cancelled.
    expect(await codeOf(save(w.admin, [dnf("a1")], false))).toBe("RESULT_INVALID");
    expect(w.calls).toEqual([]);
  });

  it("refuses a podium with a gap and saves nothing", async () => {
    const w = world();

    expect(await codeOf(save(w.admin, [ok("a1", 1), ok("a3", 3)]))).toBe("RESULT_INVALID");
    expect(await codeOf(save(w.admin, [ok("a1", 1), ok("a2", 2), ok("a4", 4)]))).toBe(
      "RESULT_INVALID",
    );
    expect(await codeOf(save(w.admin, [ok("a1", 1), ok("a2", 2), ok("a3", 2), ok("a4", 3)]))).toBe(
      "RESULT_INVALID",
    );
    expect(w.calls).toEqual([]);
  });

  it("keeps the points of the last good sheet when a correction is refused, then follows the next one", async () => {
    // Given a final predicted right by Zoé, and its full podium sent
    const w = world({ predictions: [pick("zoe", "a1", "a2", "a3")] });
    await save(w.admin, podium);
    const sent = w.sheet();

    // When the admin corrects it to a podium with a gap, then to an empty one
    expect(await codeOf(save(w.admin, [ok("a1", 1), dnf("a2"), ok("a3", 3)]))).toBe(
      "RESULT_INVALID",
    );
    expect(await codeOf(save(w.admin, []))).toBe("RESULT_NOBODY_RANKED");

    // Then neither the sheet nor the points have moved
    expect(w.sheet()).toEqual(sent);
    expect(w.eventPoints("zoe")).toBe(12);

    // And a good correction to two places, then the full podium again, are followed
    await save(w.admin, [ok("a1", 1), ok("a2", 2), dnf("a3")]);
    expect(w.eventPoints("zoe")).toBe(6);
    await save(w.admin, podium);
    expect(w.eventPoints("zoe")).toBe(12);
  });

  it("refuses a finisher with neither place nor mark, an athlete off the start list, a player", async () => {
    const w = world();

    expect(await codeOf(save(w.admin, [...podium, ok("a4", null)]))).toBe(
      "PERFORMANCE_MARK_MISSING",
    );
    expect(await codeOf(save(w.admin, [...podium, ok("stranger", 4, "11.00")]))).toBe(
      "ATHLETE_NOT_IN_EVENT",
    );
    expect(await codeOf(save(w.player, podium))).toBe("NOT_ADMIN");
    expect(w.sheet()).toEqual([]);
  });

  it("warns about a mark out of the plausible range, and saves it once the admin confirms", async () => {
    // Given a 100 m sheet whose winner ran in 2 seconds (a typo, or a deliberate entry)
    const w = world();
    const lines = [ok("a1", 1, "2.10"), ok("a2", 2, "11.00"), ok("a3", 3, "11.10")];
    const sheet = {
      eventId: EVENT,
      competitionSlug: "meeting",
      final: true,
      unit: "time" as const,
    };
    const range = { min: 9, max: 14 };

    // When the admin saves it, nothing is stored: a warning asks for a confirmation
    expect(await codeOf(saveResultSheet(w.admin).execute({ ...sheet, range, lines }))).toBe(
      "MARK_OUT_OF_RANGE_CONFIRM",
    );
    expect(w.calls).toEqual([]);

    // Then, confirmed, it is saved and scored
    await saveResultSheet(w.admin).execute({
      ...sheet,
      range,
      lines,
      confirmOutOfRange: true,
    });
    expect(w.sheet().map((l) => l.mark)).toEqual(["2.10", "11.00", "11.10"]);
  });

  it("changes nothing when the computation runs again", async () => {
    const w = world({
      predictions: [pick("zoe", "a1", "a3", "a2")],
      participants: [
        { leagueId: "L", userId: "zoe", bonuses, tablesDivisor: 10, lineup: starters("a1") },
      ],
    });
    const first = await save(w.admin, [ok("a1", 1, "10.90"), ok("a2", 2), ok("a3", 3)]);

    const again = await recomputeResultSheet(w.admin).execute({
      eventId: EVENT,
      competitionSlug: "meeting",
      final: true,
    });

    expect(again.predictions).toEqual(first.predictions);
    expect(again.manager).toEqual(first.manager);
  });

  it("stores the same Manager scores for any sheet and lineups, however often it is sent again", async () => {
    // Any finishers in order, with or without a mark, and any lineups among the start list.
    const sheet = fc
      .tuple(
        fc.shuffledSubarray(START_LIST, { minLength: 1, maxLength: 6 }),
        fc.array(fc.integer({ min: 0, max: 150 }), { minLength: 6, maxLength: 6 }),
      )
      .map(([order, tenths]) =>
        order.map((id, i) => ok(id, i + 1, (10.5 + (i + tenths[i]! / 100) / 10).toFixed(2))),
      );
    const lineups = fc.array(fc.option(fc.subarray(START_LIST, { minLength: 1, maxLength: 3 })), {
      minLength: 1,
      maxLength: 4,
    });

    await fc.assert(
      fc.asyncProperty(sheet, lineups, fc.integer({ min: 1, max: 3 }), async (lines, picks, n) => {
        const participants = picks.map((ids, i) => ({
          leagueId: "L",
          userId: `u${i}`,
          bonuses,
          tablesDivisor: 10,
          lineup: ids && starters(...ids),
        }));
        const w = world({ participants });

        const first = await save(w.admin, lines);
        for (let i = 0; i < n; i++) await save(w.admin, lines);

        expect(first.manager).toHaveLength(participants.length);
        expect(participants.map((p) => w.manager(p.userId))).toEqual(first.manager);
      }),
    );
  });
});

describe("previewResultSheet", () => {
  const sheet = { eventId: EVENT, competitionSlug: "meeting", final: true, unit: "time" as const };

  it("gives the summary the sending then stores, without writing anything", async () => {
    // Given a final predicted by three players, one with the perfect podium, on a FrenchTrack challenge
    const w = world({
      predictions: [
        pick("zoe", "a1", "a2", "a3"),
        pick("max", "a4", "a5", "a6"),
        pick("lea", "a2", "a1", "a3"),
      ],
      frenchTrack: { first: "a1", second: "a4", third: "a5" },
    });
    const lines = [ok("a1", 1, "10.80"), ok("a2", 2, "10.90"), ok("a3", 3, "11.00")];

    // When the admin checks the sheet before sending it
    const preview = await previewResultSheet(w.admin).execute({ ...sheet, lines });

    // Then nothing is written, and the podium shows with its marks
    expect(w.calls).toEqual([]);
    expect(w.sheet()).toEqual([]);
    expect(preview.podium).toEqual([
      { athleteId: "a1", rank: 1, mark: "10.80" },
      { athleteId: "a2", rank: 2, mark: "10.90" },
      { athleteId: "a3", rank: 3, mark: "11.00" },
    ]);
    // And once sent, the real computation gives the same figures
    const sent = await save(w.admin, lines);
    expect(preview.summary).toEqual(sheetSummary(sent.predictions!, w.frenchTrackPoints()));
    expect(preview.summary).toEqual({ scored: 3, perfect: 1, beatFrenchTrack: 2 });
    expect(preview.predictions).toEqual(sent.predictions);
  });

  it("has no FrenchTrack tile without a challenge, and no figures on a heat", async () => {
    const w = world({ predictions: [pick("zoe", "a1", "a2", "a3")] });

    const final = await previewResultSheet(w.admin).execute({ ...sheet, lines: podium });
    const heat = await previewResultSheet(w.admin).execute({
      ...sheet,
      final: false,
      lines: podium,
    });

    expect(final.summary).toEqual({ scored: 1, perfect: 1, beatFrenchTrack: null });
    expect(heat.summary).toBeNull();
    expect(w.calls).toEqual([]);
  });

  it("refuses the sheets the sending refuses, with the same codes", async () => {
    const w = world();
    const check = (lines: Performance[], confirmOutOfRange = false) =>
      codeOf(
        previewResultSheet(w.admin).execute({
          ...sheet,
          range: { min: 9, max: 14 },
          lines,
          confirmOutOfRange,
        }),
      );

    expect(await check([ok("a1", 1), ok("a3", 3)])).toBe("RESULT_INVALID");
    expect(await check([dnf("a1")])).toBe("RESULT_NOBODY_RANKED");
    expect(await check([...podium, ok("a4", null)])).toBe("PERFORMANCE_MARK_MISSING");
    const typo = [ok("a1", 1, "2.10"), ok("a2", 2, "11.00"), ok("a3", 3, "11.10")];
    expect(await check(typo)).toBe("MARK_OUT_OF_RANGE_CONFIRM");
    expect(await check(typo, true)).toBe("no error");
    expect(w.calls).toEqual([]);
  });

  it("names the empty places of an incomplete podium, with nobody on a perfect podium (#2382)", async () => {
    const w = world({ predictions: [pick("zoe", "a1", "a2", "a3")] });
    const check = (lines: Performance[], final = true) =>
      previewResultSheet(w.admin).execute({ ...sheet, final, lines });

    expect(await check(podium)).toMatchObject({ emptyRanks: [], summary: { perfect: 1 } });
    expect(await check([ok("a1", 1), ok("a2", 2)])).toMatchObject({
      emptyRanks: [3],
      summary: { scored: 1, perfect: 0 },
    });
    expect(await check([ok("a1", 1)], false)).toMatchObject({ emptyRanks: [2, 3] });
  });

  it("tells the PB ticked with a mark the known record beats, on a final as on a heat (#2396)", async () => {
    // Given a fourth athlete whose PB is 10.85
    const w = world({
      known: [{ athleteId: "a4", kind: "pb", mark: "10.85", value: 10.85, date: "2025-07-01" }],
    });
    const lines = [...podium, { ...ok("a4", 4, "10.99"), records: ["pb" as const] }];

    // When the admin checks a sheet with « PB » ticked at 10.99
    for (const final of [true, false]) {
      const preview = await previewResultSheet(w.admin).execute({ ...sheet, final, lines });

      // Then the gap shows, and nothing stops the sending
      expect(preview.recordGaps).toEqual([
        { athleteId: "a4", kind: "pb", mark: "10.99", known: "10.85" },
      ]);
    }
  });

  it("tells how many finished Manager seasons the result may change, on a final as on a heat (#3012)", async () => {
    const w = world({ finishedSeasons: 2 });

    for (const final of [true, false]) {
      const preview = await previewResultSheet(w.admin).execute({ ...sheet, final, lines: podium });
      expect(preview.finishedSeasons).toBe(2);
    }
  });

  it("previews any sheet with the points the sending stores", async () => {
    const prediction = fc
      .shuffledSubarray(START_LIST, { minLength: 3, maxLength: 3 })
      .map(([first, second, third]) => ({ first: first!, second: second!, third: third! }));
    const lines = fc
      .shuffledSubarray(START_LIST, { minLength: 3, maxLength: 6 })
      .map((order) => order.map((id, i) => ok(id, i + 1)));

    await fc.assert(
      fc.asyncProperty(
        lines,
        fc.array(prediction, { maxLength: 12 }),
        async (sheetLines, picks) => {
          const w = world({ predictions: picks.map((p, n) => ({ ...p, userId: `u${n}` })) });
          const preview = await previewResultSheet(w.admin).execute({
            ...sheet,
            lines: sheetLines,
          });
          const sent = await save(w.admin, sheetLines);
          expect(preview.predictions).toEqual(sent.predictions);
        },
      ),
    );
  });
});

describe("saveResultSheet, places 1 to 3 only: the same prediction points as before (S1 to S12)", () => {
  // Twenty players: the case under test, then 19 who pick a6 to win (flair needs 10 predictions).
  const crowd = Array.from({ length: 19 }, (_, n) => pick(`p${n}`, "a6", "a5", "a4"));
  const cases: [string, Pick, Pick[], number][] = [
    ["S1 perfect podium in order", pick("me", "a1", "a2", "a3"), [], 12],
    ["S2 winner found, the other two off the podium", pick("me", "a1", "a4", "a5"), [], 3],
    ["S3 winner found, 2nd and 3rd swapped", pick("me", "a1", "a3", "a2"), [], 5],
    ["S4 three right athletes, all misplaced", pick("me", "a2", "a3", "a1"), [], 3],
    ["S5 nobody on the podium", pick("me", "a4", "a5", "a6"), [], 0],
    ["S7 winner found by 1 player in 20", pick("me", "a1", "a4", "a5"), crowd, 5],
    ["S10 perfect podium + flair", pick("me", "a1", "a2", "a3"), crowd, 14],
  ];

  it.each(cases)("%s", async (_, prediction, others, expected) => {
    const w = world({ predictions: [prediction, ...others] });

    await save(w.admin, podium);

    expect(w.eventPoints("me")).toBe(expected);
  });

  it("S8 no flair under 10 predictions", async () => {
    const w = world({ predictions: [pick("me", "a1", "a4", "a5"), ...crowd.slice(0, 8)] });
    await save(w.admin, podium);
    expect(w.eventPoints("me")).toBe(3);
  });

  it("S11 two athletes tied 3rd: either one in 3rd gets the place points", async () => {
    const w = world({ predictions: [pick("me", "a1", "a2", "a3"), pick("you", "a1", "a2", "a4")] });
    await save(w.admin, [...podium, ok("a4", 3)]);
    expect(w.eventPoints("me")).toBe(12);
    expect(w.eventPoints("you")).toBe(12);
  });

  it("S12 saving the same sheet twice stores the same points, without duplicates", async () => {
    const w = world({ predictions: [pick("me", "a1", "a2", "a3")] });
    await save(w.admin, podium);
    await save(w.admin, podium);
    expect(w.eventPoints("me")).toBe(12);
  });

  it("scores any podium exactly like the podium entered on its own, and again gives the same", async () => {
    const athlete = fc.constantFrom(...START_LIST);
    const prediction = fc
      .uniqueArray(athlete, { minLength: 3, maxLength: 3 })
      .map(([first, second, third]) => ({ first: first!, second: second!, third: third! }));
    // A valid podium: athletes in order, each tied with the previous one or placed by their rank.
    const sheet = fc
      .tuple(
        fc.shuffledSubarray(START_LIST, { minLength: 3, maxLength: 6 }),
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
      )
      .map(([order, ties]) => {
        const places: number[] = [];
        order.forEach((_, i) => places.push(i > 0 && ties[i] ? places[i - 1]! : i + 1));
        return order.map((id, i) => ok(id, places[i]!));
      })
      .filter((lines) => podiumFromPerformances(lines).length >= 3);

    await fc.assert(
      fc.asyncProperty(sheet, fc.array(prediction, { maxLength: 12 }), async (lines, picks) => {
        const predictions = picks.map((p, n) => ({ ...p, userId: `u${n}` }));
        const w = world({ predictions });

        await save(w.admin, lines);
        const before = predictions.map((p) => w.eventPoints(p.userId));
        await save(w.admin, lines);

        const official = podiumFromPerformances(lines);
        const context = flairContext(predictions);
        expect(before).toEqual(
          predictions.map((p) => scorePrediction(p, official, DEFAULT_RULES, context).points),
        );
        expect(predictions.map((p) => w.eventPoints(p.userId))).toEqual(before);
      }),
    );
  });
});
