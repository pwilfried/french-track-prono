import { describe, expect, it } from "vitest";

import type { EventSummary } from "@/domain/event";
import { rulesFromScale } from "@/domain/fun-facts";

import type { PointsRepository, ScoreLine } from "./compute-event-points";
import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import {
  correctScoringRules,
  listScoringRules,
  nextScaleCompetition,
  setScoringRule,
  type ScaleCorrection,
  type ScoringRule,
  type ScoringRuleRepository,
} from "./scoring-rules";

function repository(rules: ScoringRule[]) {
  const changes: ScoringRule[] = [];
  const repo: ScoringRuleRepository = {
    list: async () => rules,
    ofCompetition: async () => rules,
    correct: async () => "not_underway",
    set: async (key, value) => {
      if (!rules.some((r) => r.key === key)) return "unknown";
      changes.push({ key, value });
      return "saved";
    },
  };
  return { repo, changes };
}

describe("listScoringRules", () => {
  it("lists the podium points first and the v0.9 odds and marks after", async () => {
    const { repo } = repository([
      { key: "mark_exact", value: 5 },
      { key: "odds_exact", value: 3 },
      { key: "exact_slot", value: 3 },
    ]);

    const keys = (await listScoringRules({ rules: repo }).execute()).map((r) => r.key);

    expect(keys).toEqual(["exact_slot", "odds_exact", "mark_exact"]);
  });
});

describe("nextScaleCompetition (#1311)", () => {
  const events = (locks: Record<string, string[]>): EventReader => ({
    findBySlug: async () => null,
    listByCompetition: async (slug: string) =>
      (locks[slug] ?? []).map((lockAt) => ({ lockAt }) as EventSummary),
  });
  const next = (locks: Record<string, string[]>) =>
    nextScaleCompetition({ events: events(locks) }).execute({
      competitions: [{ slug: "running" }, { slug: "winter" }],
      now: new Date("2027-01-08T12:00:00Z"),
    });
  const [past, coming] = ["2027-01-08T11:00:00Z", "2027-01-09T18:00:00Z"];

  it("is the first competition whose first lock is still to come", async () => {
    expect(await next({ running: [coming, past], winter: [coming] })).toEqual({ slug: "winter" });
    expect(await next({ running: [coming], winter: [coming] })).toEqual({ slug: "running" });
  });

  it("is none when every competition has started", async () => {
    expect(await next({ running: [past], winter: [past] })).toBeNull();
  });
});

describe("setScoringRule", () => {
  it("keeps a joker value within its bounds", async () => {
    const { repo, changes } = repository([{ key: "joker_double", value: 2 }]);
    const set = (value: number) =>
      setScoringRule({ rules: repo }).execute({ key: "joker_double", value });

    await expect(set(3.5)).rejects.toMatchObject({ code: "JOKER_VALUE_INVALID" });
    await expect(set(2.2)).rejects.toMatchObject({ code: "JOKER_VALUE_INVALID" });
    await set(2.5);

    expect(changes).toEqual([{ key: "joker_double", value: 2.5 }]);
  });

  it("lets the admin change the points of a mark within the tolerance", async () => {
    const { repo, changes } = repository([{ key: "mark_exact", value: 5 }]);

    await setScoringRule({ rules: repo }).execute({ key: "mark_exact", value: 6 });

    expect(changes).toEqual([{ key: "mark_exact", value: 6 }]);
  });

  it.each([
    ["no value", "mark_exact", NaN],
    ["a negative value", "odds_exact", -1],
    ["a flair threshold above 1", "flair_threshold", 1.5],
  ])("refuses %s with SCORING_RULE_INVALID", async (_, key, value) => {
    const { repo, changes } = repository([{ key, value: 1 }]);

    await expect(setScoringRule({ rules: repo }).execute({ key, value })).rejects.toEqual(
      new UseCaseError("SCORING_RULE_INVALID"),
    );
    expect(changes).toEqual([]);
  });

  it("lets the admin switch a bonus off with 0", async () => {
    const { repo, changes } = repository([{ key: "flair_bonus", value: 2 }]);

    await setScoringRule({ rules: repo }).execute({ key: "flair_bonus", value: 0 });

    expect(changes).toEqual([{ key: "flair_bonus", value: 0 }]);
  });

  it("refuses an unknown rule with SCORING_RULE_UNKNOWN", async () => {
    const { repo } = repository([]);

    await expect(
      setScoringRule({ rules: repo }).execute({ key: "bonus", value: 2 }),
    ).rejects.toEqual(new UseCaseError("SCORING_RULE_UNKNOWN"));
  });
});

/**
 * « europe » is under way, one final scored: zoe found the winner only, 3 points. `answer`: what
 * the repository says to a correction; "saved" changes the scale of the competition.
 */
function underway(answer: Awaited<ReturnType<ScoringRuleRepository["correct"]>> = "saved") {
  const scale: Record<string, number> = { exact_slot: 3 };
  const corrections: ScaleCorrection[] = [];
  const stored = new Map<string, ScoreLine[]>();
  const rules: ScoringRuleRepository = {
    ...repository([]).repo,
    correct: async (correction) => {
      corrections.push(correction);
      if (answer === "saved") for (const r of correction.rules) scale[r.key] = r.value;
      return answer;
    },
  };
  const points: PointsRepository = {
    loadEvent: async () => ({
      lockAt: "2026-08-10T18:00:00Z",
      results: ["a1", "a2", "a3"].map((athleteId, i) => ({ athleteId, rank: i + 1 })),
      predictions: [{ userId: "zoe", first: "a1", second: "x", third: "y" }],
      rules: rulesFromScale(scale),
    }),
    findEventScores: async () => [],
    progress: async () => ({ withResult: [], scored: [] }),
    competitionEvents: async () => [
      { eventId: "final", final: true, startsAt: "2026-08-10T19:00:00Z", withResult: true },
    ],
    listMine: async () => [],
    replaceEventScores: async (eventId, lines) => {
      stored.set(eventId, lines);
      return "saved";
    },
  };
  return {
    corrections,
    pointsOfZoe: () => stored.get("final")?.[0]?.points,
    correct: correctScoringRules({
      rules,
      points,
      scores: {
        season: async () => [],
        sheet: async () => ({
          competitionId: "europe-id",
          lockAt: "2026-08-10T18:00:00Z",
          indoor: false,
          participants: [],
          performances: [],
        }),
        replace: async () => "saved",
        mine: async () => null,
      },
      moments: { leaguesOf: async () => [], publish: async () => 0, feed: async () => [] },
      ranking: { competitionLines: async () => [] },
      now: () => new Date("2026-08-11T09:00:00Z"),
    }),
  };
}

const CORRECTION: ScaleCorrection = {
  competitionSlug: "europe",
  rules: [{ key: "exact_slot", value: 5 }],
  reason: " Faute de frappe ",
  announcement: { title: " Barème corrigé ", subtitle: "La bonne place vaut 5 points." },
  notify: true,
};

describe("correctScoringRules", () => {
  it("corrects the scale of the competition under way and computes its points again", async () => {
    const w = underway();

    expect(await w.correct.execute(CORRECTION)).toEqual({ finals: 1 });

    expect(w.pointsOfZoe()).toBe(5);
    expect(w.corrections).toEqual([
      {
        ...CORRECTION,
        reason: "Faute de frappe",
        announcement: { title: "Barème corrigé", subtitle: "La bonne place vaut 5 points." },
      },
    ]);
  });

  it.each([
    ["without a value", { rules: [] }, "SCORING_RULE_INVALID"],
    [
      "with one wrong value",
      {
        rules: [
          { key: "exact_slot", value: 5 },
          { key: "wrong_place", value: -1 },
        ],
      },
      "SCORING_RULE_INVALID",
    ],
    ["without a reason", { reason: "  " }, "SCALE_REASON_INVALID"],
    ["with an endless reason", { reason: "a".repeat(201) }, "SCALE_REASON_INVALID"],
    [
      "without an announcement",
      { announcement: { title: " ", subtitle: null } },
      "ANNOUNCEMENT_INVALID",
    ],
  ] as const)("refuses a correction %s", async (_, change, code) => {
    const w = underway();

    await expect(
      w.correct.execute({ ...CORRECTION, ...change } as ScaleCorrection),
    ).rejects.toEqual(new UseCaseError(code));
    expect(w.corrections).toEqual([]);
  });

  it.each([
    ["not_admin", "NOT_ADMIN"],
    ["unknown", "SCORING_RULE_UNKNOWN"],
    ["competition_not_found", "COMPETITION_NOT_FOUND"],
    ["not_underway", "COMPETITION_NOT_UNDERWAY"],
  ] as const)("computes nothing when the correction is refused (%s)", async (answer, code) => {
    const w = underway(answer);

    await expect(w.correct.execute(CORRECTION)).rejects.toEqual(new UseCaseError(code));
    expect(w.pointsOfZoe()).toBeUndefined();
  });
});
