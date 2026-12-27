import { PREDICTION_JOKERS, type PredictionJoker } from "./league-jokers";

/**
 * The jokers of a prediction league, chosen by its creator (#2043, mock-up validated on 23 Dec
 * 2026): 5 cards among the active ones, or all of them when fewer are left (#2549), every member
 * gets the same. Two ready-made sets, changed card by card. A public league plays the cards of its
 * 4 fixed ones the admin left on (#2389). Same rules as `private.check_joker_hand` and
 * `private.default_joker_hand` (supabase/migrations/20261225192549_joker_hand_size.sql).
 */
export const JOKER_HAND_SIZE = 5;

/** How many cards a private league takes, given the active jokers of the game. */
export const jokerHandSize = (active: readonly string[]) =>
  Math.min(JOKER_HAND_SIZE, active.length);

export type JokerSet = "classic" | "chaos";

/** « Classique » (the default) and « Chaos », in the order the mock-up shows them. */
export const JOKER_SETS: Record<JokerSet, readonly PredictionJoker[]> = {
  classic: ["double", "all_or_nothing", "safety_net", "spy", "outsider"],
  chaos: ["sabotage", "mirror", "double", "all_or_nothing", "chrono"],
};

/** The 4 jokers of every public league: never a sabotage between strangers. */
export const PUBLIC_LEAGUE_JOKERS: readonly PredictionJoker[] = [
  "safety_net",
  "spy",
  "outsider",
  "cocorico",
];

const sameCards = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((joker) => b.includes(joker));

/** The ready-made set a hand is, whatever its order; null for a hand of the creator's own. */
export function jokerSetOf(jokers: readonly string[]): JokerSet | null {
  if (sameCards(jokers, JOKER_SETS.classic)) return "classic";
  if (sameCards(jokers, JOKER_SETS.chaos)) return "chaos";
  return null;
}

/** The jokers in the order of the catalogue, as every screen shows them. */
export function inCatalogueOrder(jokers: readonly PredictionJoker[]): PredictionJoker[] {
  return [...jokers].sort((a, b) => PREDICTION_JOKERS.indexOf(a) - PREDICTION_JOKERS.indexOf(b));
}

export type JokerChoice<T extends string> =
  { ok: true; jokers: T[] } | { ok: false; code: "LEAGUE_JOKERS_INVALID" };

/**
 * The cards a creator sent, in the order of the catalogue: distinct, known, 5 at most. Which are
 * turned on, so how many it takes, the database says.
 */
export function checkJokerCards<T extends string>(
  jokers: readonly string[],
  catalogue: readonly T[],
): JokerChoice<T> {
  const known = catalogue.filter((joker) => jokers.includes(joker));
  // An unknown card or one sent twice leaves fewer known ones than were sent.
  if (jokers.length > JOKER_HAND_SIZE || known.length !== jokers.length) {
    return { ok: false, code: "LEAGUE_JOKERS_INVALID" };
  }
  return { ok: true, jokers: known };
}

/** A full hand (`jokerHandSize`) of the active jokers (`active`), or LEAGUE_JOKERS_INVALID. */
export function validateJokerHand<T extends string>(
  jokers: readonly string[],
  active: readonly string[],
  catalogue: readonly T[],
): JokerChoice<T> {
  const full =
    jokers.length === jokerHandSize(active) && jokers.every((joker) => active.includes(joker));
  return full ? checkJokerCards(jokers, catalogue) : { ok: false, code: "LEAGUE_JOKERS_INVALID" };
}

/** The hand of a private prediction league. */
export const validateJokerChoice = (jokers: readonly string[], active: readonly string[]) =>
  validateJokerHand(jokers, active, PREDICTION_JOKERS);

/** A card touched: taken back if chosen, added if there is room; a sixth is refused. */
export function toggleJoker<T extends string>(
  jokers: readonly T[],
  joker: T,
): { jokers: readonly T[]; refused: boolean } {
  if (jokers.includes(joker)) return { jokers: jokers.filter((j) => j !== joker), refused: false };
  if (jokers.length >= JOKER_HAND_SIZE) return { jokers, refused: true };
  return { jokers: [...jokers, joker], refused: false };
}

/** How many cards the hand still needs, given the active jokers. */
export function missingCards(jokers: readonly string[], active: readonly string[]): number {
  return Math.max(0, jokerHandSize(active) - jokers.length);
}

/**
 * The cards chosen at first: the proposed ones still on, one turned off not replaced (#2378); all
 * the active ones when no more than 5 are left, the only hand possible (#2549).
 */
export function handAtFirst<T extends string>(
  proposed: readonly T[],
  available: readonly T[],
): readonly T[] {
  if (available.length <= JOKER_HAND_SIZE) return available;
  return proposed.filter((joker) => available.includes(joker));
}

/** How many cards the hand chosen at first still needs. */
export const missingAtFirst = <T extends string>(proposed: readonly T[], available: readonly T[]) =>
  missingCards(handAtFirst(proposed, available), available);

/** How many cards too many: a league made before v0.65 keeps its 9 until the creator saves 5. */
export function excessCards(jokers: readonly string[]): number {
  return Math.max(0, jokers.length - JOKER_HAND_SIZE);
}

/** How long a joker the admin turned on shows « Nouveau » on the cards to choose from (#2043). */
const NEW_JOKER_DAYS = 30;

/** Whether a joker turned on at `activatedAt` (null: on since the start) is still « Nouveau ». */
export function isNewJoker(activatedAt: string | null, now: Date): boolean {
  if (!activatedAt) return false;
  return now.getTime() - Date.parse(activatedAt) < NEW_JOKER_DAYS * 24 * 60 * 60 * 1000;
}
