import { EXPRESS_PLACE_POINTS } from "./manager-express-score";
import { NATIONAL_TEAM_PLACES } from "./national-team";
import { emptyRanks } from "./official-result";
import type { Performance } from "./performance";

/** A game that counts places of an event after the podium of the predictions (#3027). */
export type PlaceGame = "manager" | "manager_express" | "national_team";

/** How many places the admin enters for each game. */
const GAME_PLACES: Record<PlaceGame, number> = {
  manager: 6,
  manager_express: EXPRESS_PLACE_POINTS.length,
  national_team: NATIONAL_TEAM_PLACES,
};

/** The places a results sheet must have, and the games that ask for that many. */
export type PlacesToEnter = { games: PlaceGame[]; places: number };

/** What the most demanding of these games asks for; null without any: the podium is enough. */
export function placesToEnter(games: PlaceGame[]): PlacesToEnter | null {
  if (games.length === 0) return null;
  const places = Math.max(...games.map((game) => GAME_PLACES[game]));
  return { games: games.filter((game) => GAME_PLACES[game] === places), places };
}

/**
 * The places from the 1st to the `places`th nobody was given yet. A place skipped by a tie is not
 * missing, nor one nobody is left to take: a start list of `startList` athletes without its DNS,
 * DNF and DQ.
 */
export function missingPlaces(
  lines: Pick<Performance, "status" | "place">[],
  startList: number,
  places: number,
): number[] {
  const out = lines.filter((line) => line.status !== "ok").length;
  const ranks = lines.flatMap(({ place }) => (place === null ? [] : [{ rank: place }]));
  return emptyRanks(ranks, Math.min(places, startList - out));
}
