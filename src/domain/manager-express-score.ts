/**
 * Manager express (#2041): the points of a team and the ranking of the evening. Each athlete scores
 * by their place in their event: 10, 7, 5, 3, 2 and 1 for the first six, nothing otherwise (no
 * result yet, a DNS, DNF or DQ, an event called off). At equal points, the player who spent fewer
 * credits goes ahead; same points and same credits: ex aequo. Same rules as express_ranking in the
 * database (20261224080000_manager_express_ranking.sql), which computes the points.
 */

/** The points of the first six places of an event. */
export const EXPRESS_PLACE_POINTS: readonly number[] = [10, 7, 5, 3, 2, 1];

/** An athlete's result in their event (event_performances). */
export type ExpressPerformance = { status: "ok" | "dns" | "dnf" | "dq"; place: number | null };

/** The points an athlete brings: by their place, or 0 (no result yet included). */
export function expressPlacePoints(performance: ExpressPerformance | undefined): number {
  if (performance?.status !== "ok" || performance.place === null) return 0;
  return EXPRESS_PLACE_POINTS[performance.place - 1] ?? 0;
}

/** A player of the evening: the points of their team and the credits it cost. */
export type ExpressScoreLine = { userId: string; pseudo: string; points: number; spent: number };

/**
 * A ranked line. `showSpent`: the credits split this player from a neighbour with the same points,
 * so the line says them.
 */
export type ExpressRankedLine = ExpressScoreLine & { rank: number; showSpent: boolean };

/** The ranking of the evening: points, then fewer credits; ex aequo lines in pseudo order. */
export function expressRanking(lines: ExpressScoreLine[]): ExpressRankedLine[] {
  const sorted = [...lines].sort(
    (a, b) =>
      b.points - a.points ||
      a.spent - b.spent ||
      a.pseudo.localeCompare(b.pseudo, "fr") ||
      (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
  );
  const splits = (a: ExpressScoreLine | undefined, b: ExpressScoreLine) =>
    a !== undefined && a.points === b.points && a.spent !== b.spent;
  let rank = 0;
  return sorted.map((l, i) => {
    const previous = sorted[i - 1];
    if (!previous || previous.points !== l.points || previous.spent !== l.spent) rank = i + 1;
    return { ...l, rank, showSpent: splits(previous, l) || splits(sorted[i + 1], l) };
  });
}
