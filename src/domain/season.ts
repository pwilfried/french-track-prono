/**
 * The season of the game (#1225): the athletics season, from the cutover (1 October by default,
 * set in the back-office) to the day before the next one. A season is known by the year of the
 * summer it ends in (2027 runs from 1 October 2026 to 30 September 2027) and named « 2026-27 ».
 * Rankings, trophies, season badges and the Témoin d'or follow it; an athlete's SB stays on the
 * calendar year (src/domain/athlete.ts), a rule of athletics.
 */

/** The first day of a season, every year: a month (7 to 12) and a day of that month. */
export type SeasonCutover = { month: number; day: number };

export const DEFAULT_CUTOVER: SeasonCutover = { month: 10, day: 1 };

const DAYS_IN_MONTH: Record<number, number> = { 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };

/**
 * A cutover the game accepts: a real day from July to December. In the first half of the year, a
 * season would end in the summer of the year it starts and « 2026-27 » would lie.
 */
export function isCutover(cutover: SeasonCutover): boolean {
  const days = DAYS_IN_MONTH[cutover.month];
  return (
    days !== undefined && Number.isInteger(cutover.day) && cutover.day >= 1 && cutover.day <= days
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const cutoverDay = (year: number, cutover: SeasonCutover) =>
  `${year}-${pad(cutover.month)}-${pad(cutover.day)}`;

/** The season of a day (YYYY-MM-DD, Paris time): the year of the summer it ends in. */
export function seasonOf(day: string, cutover: SeasonCutover): number {
  const year = Number(day.slice(0, 4));
  return day.slice(0, 10) >= cutoverDay(year, cutover) ? year + 1 : year;
}

/** A competition belongs to the season of its last day. */
export function competitionSeason(competition: { endsOn: string }, cutover: SeasonCutover): number {
  return seasonOf(competition.endsOn, cutover);
}

/** The one way a season is written: « 2026-27 ». */
export function seasonName(season: number): string {
  return `${season - 1}-${pad(season % 100)}`;
}

/** The first and last days of a season (YYYY-MM-DD, both in it). */
export function seasonBounds(
  season: number,
  cutover: SeasonCutover,
): { startsOn: string; endsOn: string } {
  const next = new Date(`${cutoverDay(season, cutover)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() - 1);
  return { startsOn: cutoverDay(season - 1, cutover), endsOn: next.toISOString().slice(0, 10) };
}

/** A season is over the day after its last day (`today`: YYYY-MM-DD, Paris time). */
export function seasonOver(season: number, today: string, cutover: SeasonCutover): boolean {
  return seasonOf(today, cutover) > season;
}

/**
 * The seasons the daily draw of the trophies (#1134) awards on `today` (YYYY-MM-DD, Paris time):
 * the current one and, during the month after the cutover, the one just over (its general ranking
 * is final then).
 */
export function seasonsToDraw(today: string, cutover: SeasonCutover): number[] {
  const season = seasonOf(today, cutover);
  const start = new Date(`${seasonBounds(season, cutover).startsOn}T00:00:00Z`);
  start.setUTCMonth(start.getUTCMonth() + 1);
  return today < start.toISOString().slice(0, 10) ? [season - 1, season] : [season];
}

/**
 * The season the rankings, the badges and the season figures of the profile show (#1225, owner's
 * decision of 6 December 2026): the latest season with at least one result, so the season just
 * over stays shown until the first result of the next one; with no result at all, the season of
 * `today` (YYYY-MM-DD, Paris time). A season after today's never shows (a test competition far
 * ahead). A trophy keeps the season of its competition.
 */
export function displayedSeason(
  competitions: { endsOn: string; withResults: number }[],
  today: string,
  cutover: SeasonCutover,
): number {
  return rankingSeasons(competitions, today, cutover)[0]!;
}

/** The seasons with at least one result, each once, the newest first. */
export function scoredSeasons(
  competitions: { endsOn: string; withResults: number }[],
  cutover: SeasonCutover,
): number[] {
  const seasons = competitions
    .filter((c) => c.withResults > 0)
    .map((c) => competitionSeason(c, cutover));
  return [...new Set(seasons)].sort((a, b) => b - a);
}

/**
 * The seasons a ranking offers in its picker (#1963): those with a result up to today's, the
 * newest first, so the first one is `displayedSeason`; today's season alone when none has one.
 */
export function rankingSeasons(
  competitions: { endsOn: string; withResults: number }[],
  today: string,
  cutover: SeasonCutover,
): number[] {
  const current = seasonOf(today, cutover);
  const seasons = scoredSeasons(competitions, cutover).filter((season) => season <= current);
  return seasons.length ? seasons : [current];
}

/**
 * The season asked in an address (`?saison=2026`, #1963): kept only when it is a year among the
 * seasons offered, so a made-up value never reaches a read.
 */
export function seasonAsked(asked: string | undefined, offered: number[]): number | null {
  if (!asked || !/^\d{4}$/.test(asked)) return null;
  const season = Number(asked);
  return offered.includes(season) ? season : null;
}

/** Whether a season is under way, over, or still to come (`today`: YYYY-MM-DD, Paris time). */
export function seasonState(
  season: number,
  today: string,
  cutover: SeasonCutover,
): "current" | "over" | "coming" {
  const current = seasonOf(today, cutover);
  return season === current ? "current" : season < current ? "over" : "coming";
}

/** The total of all seasons in an address (`?saison=toutes`, #1963). */
export const ALL_SEASONS = "toutes";

/**
 * The season a ranking shows (#1963): the one of the address when offered, else the newest; and
 * the seasons it adds up, every one offered for the total of all seasons (« Général » and the
 * profile only: a league plays season by season), which needs two seasons at least.
 */
export function seasonChoice(
  asked: string | undefined,
  offered: number[],
  options: { cumulative: boolean },
): { season: number; asked: number | typeof ALL_SEASONS | null; added: number[] } {
  const newest = offered[0]!;
  if (options.cumulative && asked === ALL_SEASONS && offered.length > 1) {
    return { season: newest, asked: ALL_SEASONS, added: [...offered] };
  }
  const named = seasonAsked(asked, offered);
  return { season: named ?? newest, asked: named, added: [named ?? newest] };
}

/**
 * The season « Général » and the profile open on for a player (#1963), from the seasons offered
 * (the newest first) and those where the player has points: the only one where they have points,
 * so they never open at 0 next to the season holding them; otherwise the newest.
 */
export function playerOpeningSeason(offered: number[], withPoints: number[]): number {
  const newest = offered[0]!;
  if (withPoints.includes(newest)) return newest;
  const scored = offered.filter((s) => withPoints.includes(s));
  return scored.length === 1 ? scored[0]! : newest;
}

/**
 * The season to propose to a player who has no point in the one shown (#1963): the newest other
 * season offered where they have points, or none.
 */
export function seasonToSee(shown: number, offered: number[], withPoints: number[]): number | null {
  return offered.find((s) => s !== shown && withPoints.includes(s)) ?? null;
}
