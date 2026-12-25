import type { ScoringRules } from "./scoring";

/** One value of the scale, by its key in snake case (`exact_slot`…). */
export type ScaleValue = { key: string; value: number };

/** A value as it was saved: every save is kept, none is changed afterwards. */
export type ScaleVersion = ScaleValue & {
  /** ISO 8601. */
  savedAt: string;
  /** « Corriger une erreur »: the competition it corrects, the only one it counts for. */
  corrects?: string;
};

/**
 * The scale a competition is scored with (#1309): for each rule, the last value saved before its
 * first lock (`firstLockAt`; null without an event: the last one saved), unless a correction was
 * made for it. A rule created after that lock counts with its first value. `versions` go from the
 * oldest to the latest. The database applies the same rule (`competition_scale()`).
 */
export function scaleOfCompetition(
  versions: readonly ScaleVersion[],
  competition: { slug: string; firstLockAt: string | null },
): ScaleValue[] {
  const lock = competition.firstLockAt === null ? Infinity : Date.parse(competition.firstLockAt);
  const keys = [...new Set(versions.map((v) => v.key))];
  return keys.flatMap((key) => {
    const ofRule = versions.filter((v) => v.key === key);
    const general = ofRule.filter((v) => v.corrects === undefined);
    const kept =
      ofRule.findLast((v) => v.corrects === competition.slug) ??
      general.findLast((v) => Date.parse(v.savedAt) < lock) ??
      general[0];
    return kept ? [{ key, value: kept.value }] : [];
  });
}

/** The name in the calculation of each rule stored in `scoring_rules`. */
const RULE_NAMES: Record<string, keyof ScoringRules> = {
  exact_slot: "exactSlot",
  wrong_place: "wrongPlace",
  perfect_podium: "perfectPodium",
  flair_bonus: "flairBonus",
  flair_threshold: "flairThreshold",
  flair_min_players: "flairMinPlayers",
  odds_exact: "oddsExact",
  odds_one_off: "oddsOneOff",
  odds_two_off: "oddsTwoOff",
  mark_exact: "markExact",
  mark_near: "markNear",
};

/** Whether the calculation of the points uses this rule. */
export const isScoringRule = (key: string): boolean => Object.hasOwn(RULE_NAMES, key);

/** The rules as stored, for `scorePrediction`; those the calculation does not use are left out. */
export function scoringRulesOf(values: readonly ScaleValue[]): Partial<ScoringRules> {
  return Object.fromEntries(
    values.filter((v) => isScoringRule(v.key)).map((v) => [RULE_NAMES[v.key], v.value]),
  );
}

/** Whether `rules` has every value the calculation needs. */
export const isFullScale = (rules: Partial<ScoringRules>): rules is ScoringRules =>
  Object.values(RULE_NAMES).every((name) => rules[name] !== undefined);
