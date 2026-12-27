/**
 * The seasons of a predictions league (#1200, owner's rules of 23 and 29 November 2026): the
 * league lives on from one athletics season to the next (same members, name and feed) but its
 * ranking starts again at zero each season (src/domain/season.ts). One ranking per league and
 * season, frozen once the season is finished. The admin of the league (or of the app) closes it
 * when no event is in progress; a league closed in the season still running reopens with its
 * points, one closed in a season now over relaunches at zero. Same rules as
 * supabase/migrations/20261206090000_league_seasons.sql. Predictions leagues only.
 */
import {
  competitionSeason,
  scoredSeasons,
  seasonOf,
  seasonOver,
  type SeasonCutover,
} from "./season";

/** An event of the league: its lock, and whether its points exist. */
export type LeagueSeasonEvent = { lockAt: string; scored: boolean };

/** A competition of the league (last day YYYY-MM-DD) with its events. */
export type LeagueSeasonCompetition = { endsOn: string; events: LeagueSeasonEvent[] };

/** The seasons of a league, each once, oldest first: those of its competitions. */
export function leagueSeasons(
  competitions: { endsOn: string }[],
  cutover: SeasonCutover,
): number[] {
  return [...new Set(competitions.map((c) => competitionSeason(c, cutover)))].sort((a, b) => a - b);
}

/**
 * The season a league shows first (`today`: YYYY-MM-DD, Paris time): the season of its nearest
 * competition not over yet, otherwise of its last one; today's season for a league without any.
 */
export function currentLeagueSeason(
  competitions: { endsOn: string }[],
  today: string,
  cutover: SeasonCutover,
): number {
  const ends = competitions.map((c) => c.endsOn).sort();
  const day = ends.find((endsOn) => endsOn >= today) ?? ends.at(-1);
  return day ? seasonOf(day, cutover) : seasonOf(today, cutover);
}

/**
 * The season a league opens on (#1963): the only season where its competitions have results, so
 * a league never opens at 0 next to the season holding its points; otherwise, with points in
 * several seasons or in none, the season of its nearest competition (`currentLeagueSeason`).
 */
export function openingLeagueSeason(
  competitions: { endsOn: string; withResults: number }[],
  today: string,
  cutover: SeasonCutover,
): number {
  const scored = scoredSeasons(competitions, cutover);
  return scored.length === 1 ? scored[0]! : currentLeagueSeason(competitions, today, cutover);
}

/** The competitions of a league its ranking counts in a season; all of them when none is known. */
export function leagueSlugsOfSeason(
  league: { competitionSlugs: string[] },
  counted: { slug: string; endsOn: string }[],
  season: number,
  cutover: SeasonCutover,
): string[] {
  return counted.length > 0
    ? counted.filter((c) => competitionSeason(c, cutover) === season).map((c) => c.slug)
    : league.competitionSlugs;
}

/** An event is in progress between its lock and its points (`now`: an ISO instant). */
export function eventInProgress(event: LeagueSeasonEvent, now: string): boolean {
  return !event.scored && Date.parse(event.lockAt) <= Date.parse(now);
}

/** A league can be closed while none of its events is in progress. */
export function canCloseLeague(competitions: LeagueSeasonCompetition[], now: string): boolean {
  return !competitions.some((c) => c.events.some((e) => eventInProgress(e, now)));
}

/**
 * A season of a league is finished, and its ranking frozen for good, once the season is over and
 * every event of the league's competitions of that season has its points.
 */
export function leagueSeasonFinished(
  season: number,
  competitions: LeagueSeasonCompetition[],
  today: string,
  cutover: SeasonCutover,
): boolean {
  return (
    seasonOver(season, today, cutover) &&
    competitions
      .filter((c) => competitionSeason(c, cutover) === season)
      .every((c) => c.events.every((e) => e.scored))
  );
}

/**
 * What the admin does with a closed league (`closedOn`, `today`: YYYY-MM-DD, Paris time): reopen
 * it in the season it was closed in (its points kept, the trophies of the closure taken back), or
 * relaunch it for a new season (ranking at zero, the old one stays frozen).
 */
export function closedLeagueAction(
  closedOn: string,
  today: string,
  cutover: SeasonCutover,
): "reopen" | "relaunch" {
  return seasonOf(closedOn, cutover) === seasonOf(today, cutover) ? "reopen" : "relaunch";
}
