import { validateJokerHand } from "./league-joker-choice";
import { MANAGER_JOKERS, type ManagerJoker } from "./manager-jokers";

/**
 * The jokers of a Manager league (#2212, mock-up boards/2043/choix validated on 23 Dec 2026): the
 * creator of a private league picks 5 cards among the active ones (all when fewer are left, #2549), a selection proposed
 * from the start; a public league plays the cards of its fixed simple set the admin left on. Same
 * rules as `create_manager_league` and `set_manager_league_jokers`
 * (supabase/migrations/20261225192549_joker_hand_size.sql). The leagues created before
 * keep their eight.
 */

/** The selection proposed to the creator: they may create the league without changing it. */
export const PROPOSED_MANAGER_JOKERS: readonly ManagerJoker[] = [
  "captain",
  "extended_bench",
  "coaching",
  "home_advantage",
  "express_transfer",
];

/** The 4 jokers of every public Manager league: the least strong (decision of 23 Dec 2026). */
export const PUBLIC_MANAGER_JOKERS: readonly ManagerJoker[] = [
  "home_advantage",
  "personal_best",
  "false_start",
  "scout",
];

/** The cards of the public set among the active ones: one turned off is not replaced. */
export function managerPublicHand(active: readonly string[]): ManagerJoker[] {
  return PUBLIC_MANAGER_JOKERS.filter((joker) => active.includes(joker));
}

/** The hand of a private Manager league. */
export const validateManagerJokerChoice = (jokers: readonly string[], active: readonly string[]) =>
  validateJokerHand(jokers, active, MANAGER_JOKERS);
