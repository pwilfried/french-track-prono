// The ranking by family of the band (#1342): the players of a family who agreed to appear in it,
// on the points of the season. A family is ranked once enough players agreed.
import { animalOf, BAND_ORDER, type Animal } from "./band";
import type { Discipline } from "./discipline";

/** A family is ranked from this many players who agreed (as the clubs, #386): 5 for now. */
export const MIN_FAMILY_PLAYERS = 5;

/** Whether a family with this many players who agreed shows its ranking. */
export function familyRankingShown(players: number, minPlayers = MIN_FAMILY_PLAYERS): boolean {
  return players >= minPlayers;
}

/**
 * The families of the band of the disciplines a player practises, each once, in the order of the
 * profile (sprint first); relays and unknown disciplines have none.
 */
export function animalsOfDisciplines(
  disciplines: readonly string[],
  known: readonly Pick<Discipline, "name" | "family">[],
): Animal[] {
  const chosen = new Set(disciplines);
  const animals = new Set(known.filter((d) => chosen.has(d.name)).map((d) => animalOf(d.family)));
  return BAND_ORDER.filter((animal) => animals.has(animal));
}
