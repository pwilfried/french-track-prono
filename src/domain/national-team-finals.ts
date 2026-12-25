import type { DisciplineFamily } from "./discipline";
import { announcementResult, type SelectedAthlete } from "./national-selection";
import type { PickableAthlete } from "./national-team-picks";

/**
 * « Ma sélection » at the championship (#2344, boards/2098 overviews 4, 6, 9 and 10): the points of
 * the individual finals, computed from the results as they are. The ranking adds them up in the
 * database with the same rules (`private.national_team_totals`), as Manager express does.
 */

/** A French athlete, or a relay team, in the first eight of a final. */
export type FrenchFinalist = {
  athleteId: string;
  name: string;
  /** The discipline of the final, and its family (null when unknown). */
  event: string;
  family: DisciplineFamily | null;
  /** Athletes tied in a final share their place, so its points. */
  place: number;
  /** A relay team: it gives no points. */
  team: boolean;
};

/** An athlete with their finals, the best place first, and what they gave in all. */
export type FinalsAthlete = Pick<FrenchFinalist, "athleteId" | "name" | "family"> & {
  places: Pick<FrenchFinalist, "event" | "place">[];
  points: number;
};

export type FinalsSummary = {
  /** The points of every French athlete, picked or not. */
  france: number;
  /** The share the player's athletes gave. */
  mine: number;
  /** The player's athletes with points, best first. */
  scored: FinalsAthlete[];
  /** The French athletes with points the player did not pick, best first. */
  forgotten: FinalsAthlete[];
};

type Picks = readonly Pick<PickableAthlete, "athleteId">[];

/** The points of a place, from the scale of the championship (the 1st to the 8th). */
export const finalPlacePoints = (finalPoints: readonly number[], place: number): number =>
  finalPoints[place - 1] ?? 0;

const total = (athletes: readonly FinalsAthlete[]) =>
  athletes.reduce((sum, a) => sum + a.points, 0);

/** The points of France in the individual finals, and the part of a team. */
export function finalsSummary(
  finalPoints: readonly number[],
  picks: Picks,
  finalists: readonly FrenchFinalist[],
): FinalsSummary {
  const athletes = new Map<string, FinalsAthlete>();
  const inOrder = finalists
    .filter((f) => !f.team)
    .sort((a, b) => a.place - b.place || a.event.localeCompare(b.event, "fr"));
  for (const { athleteId, name, family, event, place } of inOrder) {
    const athlete = athletes.get(athleteId) ?? { athleteId, name, family, places: [], points: 0 };
    athlete.places.push({ event, place });
    athlete.points += finalPlacePoints(finalPoints, place);
    athletes.set(athleteId, athlete);
  }
  const best = [...athletes.values()]
    .filter((a) => a.points > 0)
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "fr"));
  const picked = new Set(picks.map((p) => p.athleteId));
  const scored = best.filter((a) => picked.has(a.athleteId));
  return {
    france: total(best),
    mine: total(scored),
    scored,
    forgotten: best.filter((a) => !picked.has(a.athleteId)),
  };
}

/** Everything a team gave: the announcement, then the finals. */
export function nationalTeamScore(team: {
  picks: Picks;
  finalPoints: readonly number[];
  /** The athletes really selected; empty before the announcement. */
  selected: readonly SelectedAthlete[];
  finals: readonly FrenchFinalist[];
}): number {
  return (
    announcementResult(team.picks, team.selected).points +
    finalsSummary(team.finalPoints, team.picks, team.finals).mine
  );
}

/** Two teams side by side: the picks they share, in the order of the other player, and the rest. */
export function compareTeams<T extends Pick<PickableAthlete, "athleteId">>(
  mine: readonly T[],
  theirs: readonly T[],
): { common: T[]; theirs: T[]; mine: T[] } {
  const without = (team: readonly T[], other: readonly T[]) =>
    team.filter((a) => !other.some((o) => o.athleteId === a.athleteId));
  const alone = without(theirs, mine);
  return { common: without(theirs, alone), theirs: alone, mine: without(mine, theirs) };
}
