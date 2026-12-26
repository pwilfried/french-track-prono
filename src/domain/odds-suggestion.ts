import { parseMark, type Discipline } from "./discipline";
import type { EventGender } from "./event";
import { degradeMark } from "./manager-price";
import type { EventOdds } from "./odds";
import { worldAthleticsPoints } from "./world-athletics-points";

/** The odds of an athlete sure to be on the podium, never less. */
export const SUGGESTED_ODDS_MIN = 1.3;
/** The odds of the biggest outsider, never more (decision of 24 Nov. 2026). */
export const SUGGESTED_ODDS_MAX = 8;
/** « Autre athlète » = the biggest proposed odds + this. */
export const OTHER_ODDS_GAP = 2;
/** How much a personal best is degraded when there is no season best (#2545). */
const PB_PENALTY = 0.02;
/** The places the entrants share. */
const PODIUM_PLACES = 3;
/** How fast the chance falls with the points: about e times less every this many points. */
const CHANCE_SCALE = 25;

/** An athlete of the start list with their PR and SB in the event's discipline, as typed. */
export type OddsEntrant = { athleteId: string; pr: string | null; sb: string | null };

export type OddsSuggestion = {
  /** The suggested odds, favourite first; null when no athlete has a mark to go on. */
  odds: EventOdds | null;
  /** The athletes left out, without a mark: the admin completes them by hand. */
  withoutMark: string[];
};

const tenth = (n: number) => Math.round(n * 10) / 10;

/**
 * The podium chance of each athlete, from their points: a logistic curve around a threshold,
 * `1 / (1 + exp((threshold − points) / 25))`. The threshold is the one where the chances of the
 * final add up to the three podium places, found by bisection: a tight final shares them, and a
 * dominant favourite leaves two for the others. Three athletes or fewer are all sure of a place.
 */
export function podiumChances(points: number[]): number[] {
  if (points.length <= PODIUM_PLACES) return points.map(() => 1);
  const chances = (threshold: number) =>
    points.map((p) => 1 / (1 + Math.exp((threshold - p) / CHANCE_SCALE)));
  // Far enough on both sides: everyone almost sure of a place at `low`, no one at `high`.
  const margin = CHANCE_SCALE * (PODIUM_PLACES + Math.log(points.length));
  let low = Math.min(...points) - margin;
  let high = Math.max(...points) + margin;
  for (let step = 0; step < 50; step += 1) {
    const middle = (low + high) / 2;
    const places = chances(middle).reduce((sum, c) => sum + c, 0);
    if (places > PODIUM_PLACES) low = middle;
    else high = middle;
  }
  return chances((low + high) / 2);
}

/**
 * The odds the back-office suggests for an event (#1212, #2545); the admin keeps the last word.
 *
 * 1. Each athlete's season best, else their personal best degraded by PB_PENALTY; an athlete
 *    without a readable mark gets no suggestion.
 * 2. The mark in World Athletics points.
 * 3. The podium chance (`podiumChances`): three places shared between the athletes with a mark.
 * 4. Odds = SUGGESTED_ODDS_MIN / the chance, rounded to the tenth and kept between
 *    SUGGESTED_ODDS_MIN and SUGGESTED_ODDS_MAX.
 * 5. « Autre athlète »: the biggest proposed odds + OTHER_ODDS_GAP.
 *
 * Favourite first; tied marks keep the start-list order. No suggestion at all without a scoring
 * table for the discipline and sex (mixed relay).
 */
export function suggestOdds(
  entrants: OddsEntrant[],
  discipline: Pick<Discipline, "name" | "unit" | "lowerIsBetter">,
  sex: EventGender,
): OddsSuggestion {
  const read = (text: string | null) => (text === null ? null : parseMark(text, discipline.unit));
  const scored = entrants.map((e) => {
    const sb = read(e.sb);
    const pr = read(e.pr);
    const value = sb ?? (pr === null ? null : degradeMark(pr, discipline, PB_PENALTY));
    const points =
      value === null || sex === "X" ? null : worldAthleticsPoints(discipline.name, sex, value);
    return { athleteId: e.athleteId, points };
  });
  const rated = scored.flatMap((s) => (s.points === null ? [] : [{ ...s, points: s.points }]));
  const withoutMark = scored.filter((s) => s.points === null).map((s) => s.athleteId);
  if (rated.length === 0) return { odds: null, withoutMark };

  rated.sort((a, b) => b.points - a.points);
  const chances = podiumChances(rated.map((r) => r.points));
  const proposed = rated.map((r, i) => ({
    athleteId: r.athleteId,
    odds: Math.min(
      SUGGESTED_ODDS_MAX,
      Math.max(SUGGESTED_ODDS_MIN, tenth(SUGGESTED_ODDS_MIN / chances[i])),
    ),
  }));
  const other = tenth(proposed[proposed.length - 1].odds + OTHER_ODDS_GAP);
  return { odds: { proposed, other }, withoutMark };
}
