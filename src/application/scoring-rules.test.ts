import { describe, expect, it } from "vitest";

import { rulesFromScale } from "@/domain/fun-facts";

import type { PointsRepository, ScoreLine } from "./compute-event-points";
import { UseCaseError } from "./errors";
import {
  correctScoringRules,
  listScoringRules,
  saveScale,
  type ScaleCorrection,
  type ScaleSave,
  type ScoringRule,
  type ScoringRuleRepository,
} from "./scoring-rules";

function repository(rules: ScoringRule[]) {
  const saves: ScaleSave[] = [];
  const repo: ScoringRuleRepository = {
    list: async () => rules,
    ofCompetition: async () => rules,
    correct: async () => "not_underway",
    save: async (change) => {
      saves.push(change);
      return { undoId: "line-1" };
    },
  };
  return { repo, saves };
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

describe("saveScale", () => {
  const four = { key: "perfect_podium", value: 4 };

  it("saves every value at once, with the announcement, and gives the line that undoes it", async () => {
    const { repo, saves } = repository([]);
    const rules = [four, { key: "flair_bonus", value: 0 }];

    const saved = await saveScale({ rules: repo }).execute({
      rules,
      announcement: { title: " Nouveau barème ", subtitle: "Podium parfait 4 pts." },
    });

    expect(saved).toEqual({ undoId: "line-1" });
    expect(saves).toEqual([
      { rules, announcement: { title: "Nouveau barème", subtitle: "Podium parfait 4 pts." } },
    ]);
  });

  it("saves the value of a joker (#1311)", async () => {
    const { repo, saves } = repository([]);
    const rules = [{ key: "joker_double", value: 2.5 }];

    await saveScale({ rules: repo }).execute({ rules, announcement: null });

    expect(saves).toEqual([{ rules, announcement: null }]);
  });

  it("saves without a word to the players", async () => {
    const { repo, saves } = repository([]);

    await saveScale({ rules: repo }).execute({ rules: [four], announcement: null });

    expect(saves).toEqual([{ rules: [four], announcement: null }]);
  });

  it.each([
    ["nothing to change", { rules: [] }, "SCORING_RULE_INVALID"],
    [
      "one value out of its bounds",
      { rules: [four, { key: "exact_slot", value: 100 }] },
      "SCORING_RULE_INVALID",
    ],
    [
      "a joker value past its bounds (#1311)",
      { rules: [{ key: "joker_double", value: 3.5 }] },
      "JOKER_VALUE_INVALID",
    ],
    [
      "a joker value between two steps",
      { rules: [{ key: "joker_double", value: 2.2 }] },
      "JOKER_VALUE_INVALID",
    ],
    ["an unknown rule", { rules: [{ key: "bonus", value: 2 }] }, "SCORING_RULE_UNKNOWN"],
    [
      "an empty announcement",
      { announcement: { title: " ", subtitle: null } },
      "ANNOUNCEMENT_INVALID",
    ],
  ] as const)("refuses %s", async (_, change, code) => {
    const { repo, saves } = repository([]);
    const input = { rules: [four], announcement: null, ...change } as ScaleSave;

    await expect(saveScale({ rules: repo }).execute(input)).rejects.toEqual(new UseCaseError(code));
    expect(saves).toEqual([]);
  });

  it.each([
    ["not_admin", "NOT_ADMIN"],
    ["unknown", "SCORING_RULE_UNKNOWN"],
  ] as const)("says why nothing was saved (%s)", async (answer, code) => {
    const repo = { save: async () => answer };

    await expect(
      saveScale({ rules: repo }).execute({ rules: [four], announcement: null }),
    ).rejects.toEqual(new UseCaseError(code));
  });
});

/**
 * « europe » is under way, one final scored: zoe found the winner only, 3 points. `answer`: what
 * the repository says to a correction; "saved" changes the scale of the competition.
 */
function underway(
  answer: Awaited<ReturnType<ScoringRuleRepository["correct"]>> = "saved",
  options: { recomputeFails?: boolean } = {},
) {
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
      if (options.recomputeFails) throw new UseCaseError("POINTS_UNAVAILABLE");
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

  it("keeps the correction when the points cannot be computed, and says so", async () => {
    const w = underway("saved", { recomputeFails: true });

    expect(await w.correct.execute(CORRECTION)).toEqual({ finals: null });
    expect(w.corrections).toHaveLength(1);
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
