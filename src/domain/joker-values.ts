/**
 * The jokers of the prediction leagues with a value the admin can set (#1311); « Filet » and
 * « Espion » have none.
 */
const VALUED_PREDICTION_JOKERS = [
  "double",
  "all_or_nothing",
  "outsider",
  "cocorico",
  "sabotage",
  "mirror",
  "chrono",
] as const;
export type ValuedPredictionJoker = (typeof VALUED_PREDICTION_JOKERS)[number];

/** The same for the Manager leagues (#2377): the four others have no value. */
const VALUED_MANAGER_JOKERS = [
  "captain",
  "personal_best",
  "false_start",
  "home_advantage",
] as const;
export type ValuedManagerJoker = (typeof VALUED_MANAGER_JOKERS)[number];

/** Both games: no joker of one has the name of a joker of the other. */
export const VALUED_JOKERS = [...VALUED_PREDICTION_JOKERS, ...VALUED_MANAGER_JOKERS] as const;
export type ValuedJoker = (typeof VALUED_JOKERS)[number];

export const isValuedJoker = (joker: string): joker is ValuedJoker =>
  (VALUED_JOKERS as readonly string[]).includes(joker);

export const isValuedManagerJoker = (joker: string | null): joker is ValuedManagerJoker =>
  (VALUED_MANAGER_JOKERS as readonly (string | null)[]).includes(joker);

/**
 * The value of each joker: the factor of « Double », « Tout ou rien », « Outsider », « Cocorico »,
 * « Capitaine » and « Record perso », the percentage « Sabotage » and « Faux départ » take off, the
 * one « Avantage terrain » adds, the points « Miroir » and « Chrono » add.
 */
export type JokerValues = Record<ValuedJoker, number>;

type JokerSetting = { initial: number; min: number; max: number; step: number };

/** The first value and the bounds of each one; the database checks the same (`scoring_rules`). */
export const JOKER_SETTINGS: Record<ValuedJoker, JokerSetting> = {
  double: { initial: 2, min: 1.5, max: 3, step: 0.5 },
  all_or_nothing: { initial: 3, min: 2, max: 5, step: 0.5 },
  outsider: { initial: 2, min: 1.5, max: 3, step: 0.5 },
  cocorico: { initial: 2, min: 1.5, max: 3, step: 0.5 },
  sabotage: { initial: 50, min: 25, max: 75, step: 5 },
  mirror: { initial: 5, min: 0, max: 10, step: 1 },
  chrono: { initial: 15, min: 5, max: 30, step: 1 },
  captain: { initial: 2, min: 1.5, max: 3, step: 0.5 },
  personal_best: { initial: 2, min: 1.5, max: 3, step: 0.5 },
  false_start: { initial: 50, min: 25, max: 75, step: 5 },
  home_advantage: { initial: 5, min: 1, max: 15, step: 1 },
};

const RULE_PREFIX = "joker_";

/** The rule of the scale that holds the value of a joker: `joker_double`… */
export const jokerRuleKey = (joker: ValuedJoker) => `${RULE_PREFIX}${joker}`;

/** The joker a rule of the scale sets the value of; null for the other rules. */
export const valuedJokerOf = (key: string): ValuedJoker | null =>
  VALUED_JOKERS.find((joker) => jokerRuleKey(joker) === key) ?? null;

/** The values in a scale (keys in snake case), the first value for a missing one. */
export function jokerValuesOf(scale: Readonly<Record<string, number>>): JokerValues {
  return Object.fromEntries(
    VALUED_JOKERS.map((joker) => [
      joker,
      scale[jokerRuleKey(joker)] ?? JOKER_SETTINGS[joker].initial,
    ]),
  ) as JokerValues;
}

export const DEFAULT_JOKER_VALUES: JokerValues = jokerValuesOf({});

/** True for a value within the bounds of the joker, on one of its steps. */
export function isJokerValue(joker: ValuedJoker, value: number): boolean {
  const { min, max, step } = JOKER_SETTINGS[joker];
  return value >= min && value <= max && Number.isInteger((value - min) / step);
}

/** The value one step up (1) or down (-1), never past the bounds. */
export function stepJokerValue(joker: ValuedJoker, value: number, direction: 1 | -1): number {
  const { min, max, step } = JOKER_SETTINGS[joker];
  return Math.min(max, Math.max(min, value + direction * step));
}
