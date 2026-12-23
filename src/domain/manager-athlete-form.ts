import type { PerformanceStatus } from "./performance";

/** How many matchdays the form bar shows (#1457). */
export const FORM_LENGTH = 5;

/** What one athlete brought on a scored matchday of the player; absent from it when not lined up. */
export type MatchdayAthlete = {
  athleteId: string;
  status: PerformanceStatus | null;
  total: number;
};

/** A scored matchday of the league, with every athlete who counted in the player's score. */
export type ScoredMatchday = { athletes: MatchdayAthlete[] };

/** The season of an athlete in the player's team (#1457): empty without any matchday played. */
export type AthleteForm = {
  /** Average Manager points over the matchdays they ran; null when they ran none. */
  average: number | null;
  /** The points of the last matchdays, oldest first, always `FORM_LENGTH` cells; null = did not run. */
  form: (number | null)[];
};

/**
 * Not entered, without a mark or a DNS: they did not run. A DNF or a DQ did start the race, so it
 * counts (0 point).
 */
const ran = (a: MatchdayAthlete | undefined): a is MatchdayAthlete =>
  a !== undefined && a.status !== null && a.status !== "dns";

/**
 * The average and the form bar of an athlete from the matchdays scored so far (#1457), the oldest
 * first. The average counts the matchdays they ran; the form is their points on each of the last
 * `FORM_LENGTH` scored matchdays, an empty cell where they did not run (or before the season began).
 */
export function athleteForm(matchdays: ScoredMatchday[], athleteId: string): AthleteForm {
  const cells = matchdays.map((m) => {
    const a = m.athletes.find((x) => x.athleteId === athleteId);
    return ran(a) ? a.total : null;
  });
  const played = cells.filter((c): c is number => c !== null);
  const last = cells.slice(-FORM_LENGTH);
  return {
    average:
      played.length === 0 ? null : Math.round(played.reduce((s, p) => s + p, 0) / played.length),
    form: [...Array<null>(FORM_LENGTH - last.length).fill(null), ...last],
  };
}
