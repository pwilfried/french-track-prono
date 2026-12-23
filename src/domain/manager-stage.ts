import type { StandingRow } from "./manager-championship";

/**
 * The stage of a French Track Manager season, as the head of the league page tells it (#1169):
 * the mercato, before matchday 1, before a matchday (lineup open), live (locked, points not
 * computed yet), after a matchday (its points computed), a bonus matchday, the end of the season.
 */
export type SeasonStage =
  "mercato" | "before_first" | "before_matchday" | "live" | "after_matchday" | "bonus" | "over";

/**
 * Once a head-to-head is computed, the league page tells its result until the next lock is this
 * close; from then on the next matchday comes first (#1169).
 */
export const AFTER_MATCHDAY_HOURS = 48;

/** A matchday as the stage reads it: its lock (null: no competition, not played). */
export type StageMatchday = {
  round: number;
  lockAt: string | null;
  bonus: boolean;
  /** Its competition has Manager scores. */
  scored: boolean;
};

export function seasonStage(input: {
  mercato: "waiting" | "open" | "closed";
  matchdays: readonly StageMatchday[];
  now: string;
}): SeasonStage {
  if (input.mercato !== "closed") return "mercato";
  const played = [...input.matchdays]
    .filter((m) => m.lockAt !== null)
    .sort((a, b) => a.round - b.round);
  const next = played.find((m) => !m.scored);
  if (!next) return played.length > 0 ? "over" : "before_first";
  const now = Date.parse(input.now);
  const lock = Date.parse(next.lockAt!);
  if (now >= lock) return "live";
  const last = played.filter((m) => m.scored).at(-1);
  if (!last) return next.bonus ? "bonus" : "before_first";
  if (!last.bonus && lock - now > AFTER_MATCHDAY_HOURS * 3_600_000) return "after_matchday";
  return next.bonus ? "bonus" : "before_matchday";
}

/** Half as much again: a large win or loss of the head-to-head, the same rule as its notification (#1982). */
const ROUT_RATIO = 1.5;

export function isRout(myScore: number, theirScore: number): boolean {
  const high = Math.max(myScore, theirScore);
  const low = Math.min(myScore, theirScore);
  return high > low && high >= Math.max(1, low) * ROUT_RATIO;
}

/** The top 3, then the one just ahead of the player and the player when out of it. */
export function miniStandings<R extends Pick<StandingRow, "userId">>(
  rows: readonly R[],
  userId: string,
): R[] {
  const at = rows.findIndex((r) => r.userId === userId);
  if (at < 3) return rows.slice(0, 3);
  return [...rows.slice(0, 3), ...rows.slice(Math.max(3, at - 1), at + 1)];
}

/** What breaks a tie on championship points, in the order of the standings; null: none. */
export type TieBreak = "wins" | "difference" | "scored" | null;

/** The player against their closest rival: the second for the first, else the one just ahead. */
export type StandingGap =
  | { kind: "lead" | "behind"; other: string; points: number }
  | { kind: "tie"; other: string; by: TieBreak };

export function standingGap(rows: readonly StandingRow[], userId: string): StandingGap | null {
  const at = rows.findIndex((r) => r.userId === userId);
  const me = rows[at];
  const other = at === 0 ? rows[1] : rows[at - 1];
  if (!me || !other) return null;
  if (me.points === other.points) {
    const by: TieBreak =
      me.wins !== other.wins
        ? "wins"
        : me.difference !== other.difference
          ? "difference"
          : me.scored !== other.scored
            ? "scored"
            : null;
    return { kind: "tie", other: other.userId, by };
  }
  return {
    kind: at === 0 ? "lead" : "behind",
    other: other.userId,
    points: Math.abs(me.points - other.points),
  };
}

/** The places won since the previous standings; negative when lost. */
export const rankMove = (before: number, after: number) => before - after;

/** The player's win by the widest margin, the first one on a tie; null without a win (#1170). */
export function biggestWin<D extends { myScore: number; theirScore: number }>(
  duels: readonly D[],
): D | null {
  let best: D | null = null;
  for (const d of duels) {
    const margin = d.myScore - d.theirScore;
    if (margin > 0 && (!best || margin > best.myScore - best.theirScore)) best = d;
  }
  return best;
}

/**
 * « Meilleur achat » (#1170): the athlete of the team who brought the most Manager points for each
 * credit paid, more points first on the same value; an athlete got for nothing who scored beats
 * any other. Null when nobody scored.
 */
export function bestBuy<B extends { paid: number; points: number }>(buys: readonly B[]): B | null {
  const value = (b: B) => (b.paid > 0 ? b.points / b.paid : Infinity);
  let best: B | null = null;
  for (const b of buys) {
    if (b.points <= 0) continue;
    if (!best || value(b) > value(best) || (value(b) === value(best) && b.points > best.points)) {
      best = b;
    }
  }
  return best;
}
