import type { Consensus, Place } from "./consensus";
import { rankByPoints } from "./event-result";

/** The spread of the points of a final shows from this many predictions (#1453). */
export const DISTRIBUTION_MIN = 20;

const PLACES: readonly Place[] = ["first", "second", "third"];
const RANK: Record<Place, 1 | 2 | 3> = { first: 1, second: 2, third: 3 };

/**
 * My place on one final among the predictions of a league, or of all the players (#1453): my
 * rank (a tie shares it), how many predictions, the best one and whether it is mine (a tie for the
 * first place counts as mine). Null when I have no prediction there.
 */
export type EventStanding = {
  rank: number;
  /** My points there. */
  points: number;
  count: number;
  best: { pseudo: string; points: number };
  mineBest: boolean;
};

const byPseudo = (a: { pseudo: string }, b: { pseudo: string }) =>
  a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" });

export function eventStanding(
  lines: { userId: string; pseudo: string; points: number }[],
  me: string,
): EventStanding | null {
  const ranked = rankByPoints(lines, byPseudo);
  const mine = ranked.find((line) => line.userId === me);
  const best = ranked[0];
  if (!mine || !best) return null;
  return {
    rank: mine.rank,
    points: mine.points,
    count: ranked.length,
    best: { pseudo: best.pseudo, points: best.points },
    mineBest: mine.rank === 1,
  };
}

const rankOf = (official: { athleteId: string; rank: number }[], athleteId: string) =>
  official.find((line) => line.athleteId === athleteId)?.rank;

/**
 * The favourite of a league for the first place (#1453): the athlete put first the most, alone at
 * the top, and whether they won. Null when the first place is shared, or without a prediction.
 */
export function firstPlaceFavourite(
  c: Consensus,
  official: { athleteId: string; rank: number }[],
): { athleteId: string; count: number; total: number; right: boolean } | null {
  const [top, next] = c.places.first;
  if (!top || (next && next.count === top.count)) return null;
  return {
    athleteId: top.athleteId,
    count: top.count,
    total: c.total,
    right: rankOf(official, top.athleteId) === 1,
  };
}

/** The favourite of each place among all the players, its share and whether it finished there. */
export function placeFavourites(
  c: Consensus,
  official: { athleteId: string; rank: number }[],
): { place: 1 | 2 | 3; athleteId: string; percent: number; right: boolean }[] {
  return PLACES.flatMap((place) => {
    const top = c.places[place][0];
    return top
      ? [
          {
            place: RANK[place],
            athleteId: top.athleteId,
            percent: top.percent,
            right: rankOf(official, top.athleteId) === RANK[place],
          },
        ]
      : [];
  });
}

/**
 * My most original pick (#1453): the least shared one, whether I am alone on it, else the share of
 * the players who made it too. Null without my prediction.
 */
export function originalPick(
  c: Consensus,
): { athleteId: string; place: 1 | 2 | 3; alone: boolean; percent: number } | null {
  if (!c.boldest) return null;
  return {
    athleteId: c.boldest.athleteId,
    place: RANK[c.boldest.place],
    alone: c.boldest.count === 1,
    percent: c.boldest.percent,
  };
}
