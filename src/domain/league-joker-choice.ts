import { PREDICTION_JOKERS, type PredictionJoker } from "./league-jokers";

/**
 * The jokers of a prediction league, chosen by its creator (#2043, mock-up validated on 23 Dec
 * 2026): exactly 5 cards among the active ones, every member gets the same. Two ready-made sets,
 * changed card by card. A public league plays the cards of its 4 fixed ones the admin left on (#2389). Same rules as
 * `create_league` and `set_league_jokers` (supabase/migrations/20261223230000_league_joker_choice.sql).
 */
export const JOKER_HAND_SIZE = 5;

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

/** Five distinct jokers among the active ones (`active`), or LEAGUE_JOKERS_INVALID. */
export function validateJokerChoice(
  jokers: readonly string[],
  active: readonly string[],
): { ok: true; jokers: PredictionJoker[] } | { ok: false; code: "LEAGUE_JOKERS_INVALID" } {
  const distinct = new Set(jokers);
  const valid =
    jokers.length === JOKER_HAND_SIZE &&
    distinct.size === JOKER_HAND_SIZE &&
    jokers.every(
      (joker) => PREDICTION_JOKERS.includes(joker as PredictionJoker) && active.includes(joker),
    );
  if (!valid) return { ok: false, code: "LEAGUE_JOKERS_INVALID" };
  return { ok: true, jokers: inCatalogueOrder(jokers as PredictionJoker[]) };
}

/** A card touched: taken back if chosen, added if there is room; a sixth is refused. */
export function toggleJoker<T extends string>(
  jokers: readonly T[],
  joker: T,
): { jokers: readonly T[]; refused: boolean } {
  if (jokers.includes(joker)) return { jokers: jokers.filter((j) => j !== joker), refused: false };
  if (jokers.length >= JOKER_HAND_SIZE) return { jokers, refused: true };
  return { jokers: [...jokers, joker], refused: false };
}

/** How many cards the hand still needs. */
export function missingCards(jokers: readonly string[]): number {
  return Math.max(0, JOKER_HAND_SIZE - jokers.length);
}

/** How many cards a hand proposed at first lacks: one the admin turned off is not replaced (#2378). */
export const missingAtFirst = (proposed: readonly string[], available: readonly string[]) =>
  missingCards(proposed.filter((joker) => available.includes(joker)));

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
