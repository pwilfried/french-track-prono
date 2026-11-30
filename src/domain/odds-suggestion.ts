import { parseMark, type Discipline } from "./discipline";
import type { EventGender } from "./event";
import { degradeMark } from "./manager-price";
import type { EventOdds } from "./odds";
import { worldAthleticsPoints } from "./world-athletics-points";

/** The odds of the favourite (decision of 24 Nov. 2026). */
export const SUGGESTED_ODDS_MIN = 1.3;
/** The odds of the biggest outsider, never more (decision of 24 Nov. 2026). */
export const SUGGESTED_ODDS_MAX = 8;
/** « Autre athlète » = the biggest proposed odds + this. */
export const OTHER_ODDS_GAP = 2;
/** A personal best used without a season best is degraded like an old PB in the Manager (#1028). */
export const OLD_PB_PENALTY = 0.05;
/** Points behind the favourite where the podium chance is one in two. */
const HALF_CHANCE_GAP = 60;
/** How fast the chance falls with the gap: e times less every this many points. */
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
 * The odds the back-office suggests for an event (#1212); the admin keeps the last word.
 *
 * 1. Each athlete's season best, else their personal best degraded by OLD_PB_PENALTY; an athlete
 *    without a readable mark gets no suggestion.
 * 2. The mark in World Athletics points.
 * 3. Podium chance: a logistic curve on the gap `d` to the best points of the field,
 *    `1 / (1 + exp((d − 60) / 25))`: about 0.92 for the favourite, one in two 60 points behind
 *    (0.17 s on a men's 100 m), almost nothing 150 points behind.
 * 4. Odds = SUGGESTED_ODDS_MIN × the favourite's chance / the athlete's chance, rounded to the
 *    tenth and kept between SUGGESTED_ODDS_MIN and SUGGESTED_ODDS_MAX: the favourite (and anyone
 *    tied with them) is always at 1.3.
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
    const value = sb ?? (pr === null ? null : degradeMark(pr, discipline, OLD_PB_PENALTY));
    const points =
      value === null || sex === "X" ? null : worldAthleticsPoints(discipline.name, sex, value);
    return { athleteId: e.athleteId, points };
  });
  const rated = scored.flatMap((s) => (s.points === null ? [] : [{ ...s, points: s.points }]));
  const withoutMark = scored.filter((s) => s.points === null).map((s) => s.athleteId);
  if (rated.length === 0) return { odds: null, withoutMark };

  rated.sort((a, b) => b.points - a.points);
  const best = rated[0].points;
  const chance = (points: number) =>
    1 / (1 + Math.exp((best - points - HALF_CHANCE_GAP) / CHANCE_SCALE));
  const proposed = rated.map((r) => ({
    athleteId: r.athleteId,
    odds: Math.min(
      SUGGESTED_ODDS_MAX,
      Math.max(SUGGESTED_ODDS_MIN, tenth((SUGGESTED_ODDS_MIN * chance(best)) / chance(r.points))),
    ),
  }));
  const other = tenth(proposed[proposed.length - 1].odds + OTHER_ODDS_GAP);
  return { odds: { proposed, other }, withoutMark };
}
