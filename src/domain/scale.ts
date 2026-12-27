import { isJokerValue, jokerRuleKey, valuedJokerOf, VALUED_JOKERS } from "./joker-values";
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
 * made for it. The first lock follows the events until it has passed, then stays (#2548): moving,
 * deleting or adding an event no longer changes the scale. A lock typed once its time was over is
 * never kept (#2565): left as is, it counts all along if it was typed before the first lock typed in
 * time (#2604); corrected or deleted, it leaves its place to that one. A rule created after that lock counts with its first value. `versions` go
 * from the oldest to the latest. The database applies the same rule (`competition_scale()`).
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

/** The rules in the order they are shown: the podium, the coup de flair, the odds, the marks. */
export const SCALE_KEYS: readonly string[] = Object.keys(RULE_NAMES);

/** The values of `rules` by stored key, the reverse of `scoringRulesOf`. */
export const storedScaleOf = (rules: ScoringRules): Record<string, number> =>
  Object.fromEntries(Object.entries(RULE_NAMES).map(([key, name]) => [key, rules[name]]));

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

/** What a rule may be worth; `step`: one tap on − or +, `unit`: the smallest difference. */
export type ScaleBounds = { min: number; max: number; step: number; unit: number };

const upTo = (max: number, min = 0): ScaleBounds => ({ min, max, step: 1, unit: 1 });

/**
 * #1310: 0 switches a bonus off; the flair threshold is a share of the players, by whole percent.
 * The database checks the same (`scoring_rules`, #2550).
 */
const BOUNDS: Record<string, ScaleBounds> = {
  exact_slot: upTo(10),
  wrong_place: upTo(5),
  perfect_podium: upTo(20),
  flair_bonus: upTo(10),
  flair_threshold: { min: 0.05, max: 0.5, step: 0.05, unit: 0.01 },
  flair_min_players: upTo(100, 3),
  odds_exact: upTo(5),
  odds_one_off: upTo(5),
  odds_two_off: upTo(5),
  mark_exact: upTo(10),
  mark_near: upTo(10),
};

/** The bounds of a rule; null for one the calculation does not use. */
export const scaleBounds = (key: string): ScaleBounds | null =>
  isScoringRule(key) ? BOUNDS[key]! : null;

/** Whether `value` counts whole `unit`s, despite the rounding of 0.29 / 0.01. */
const isWhole = (value: number, unit: number) =>
  Math.abs(value / unit - Math.round(value / unit)) < 1e-6;

/** Whether the admin may save this value. */
export function isScaleValue({ key, value }: ScaleValue): boolean {
  const joker = valuedJokerOf(key);
  if (joker) return isJokerValue(joker, value);
  const bounds = scaleBounds(key);
  return (
    bounds !== null && value >= bounds.min && value <= bounds.max && isWhole(value, bounds.unit)
  );
}

/** The value one tap away, up (1) or down (−1), always a valid one; null at the end. */
export function nextScaleValue({ key, value }: ScaleValue, direction: 1 | -1): number | null {
  const bounds = scaleBounds(key);
  if (!bounds) return null;
  const steps = value / bounds.step;
  const next = direction === 1 ? Math.floor(steps + 1e-6) + 1 : Math.ceil(steps - 1e-6) - 1;
  const kept = Math.min(
    bounds.max,
    Math.max(bounds.min, Math.round(next * bounds.step * 100) / 100),
  );
  return direction * (kept - value) > 0 ? kept : null;
}

/** A value the admin changes. */
export type ScaleChange = { key: string; before: number; after: number };

/** The calculation first, then the values of the jokers (#1311). */
const CHANGE_ORDER = [...SCALE_KEYS, ...VALUED_JOKERS.map(jokerRuleKey)];

/** What `proposed` changes in the current scale, in its order; invalid values are left out. */
export function scaleChanges(
  current: readonly ScaleValue[],
  proposed: readonly ScaleValue[],
): ScaleChange[] {
  return CHANGE_ORDER.flatMap((key) => {
    const before = current.find((v) => v.key === key)?.value;
    const after = proposed.find((v) => v.key === key);
    if (before === undefined || !after || after.value === before || !isScaleValue(after)) return [];
    return [{ key, before, after: after.value }];
  });
}
