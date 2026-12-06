import type { DisciplineFamily } from "./discipline";
import type { EventGender } from "./event";
import type { ScoreReason } from "./scoring";

/** One computed event the player predicted, with what it gave them. */
export type SeasonLine = {
  eventId: string;
  /** ISO 8601: orders the season. */
  eventStartsAt: string;
  points: number;
  reasons: ScoreReason[];
  discipline: string;
  gender: EventGender;
  /** Null when the discipline is unknown to the back-office. */
  family: DisciplineFamily | null;
};

/** One step of « Ma saison » (#1279): a computed event and the running total after it. */
export type CurvePoint = {
  eventId: string;
  startsAt: string;
  discipline: string;
  gender: EventGender;
  points: number;
  /** The cumulative points after this event. */
  total: number;
  /** What gave the most, null when the event gave nothing. */
  reason: ScoreReason | null;
};

export type SeasonStats = {
  predictions: number;
  perfectPodiums: number;
  winners: number;
  /** Rounded percentage of computed predictions that gave points. */
  successRate: number;
  /** The longest run of computed predictions in a row that gave points. */
  bestStreak: number;
  /** One point per computed event, in order, with the cumulative points. */
  curve: CurvePoint[];
  /** The line that gave the most points (the earliest when tied). */
  bestShot: (SeasonLine & { perfect: boolean; odds: number | null }) | null;
};

const byDate = (a: SeasonLine, b: SeasonLine) =>
  Date.parse(a.eventStartsAt) - Date.parse(b.eventStartsAt) || (a.eventId < b.eventId ? -1 : 1);

const has = (line: SeasonLine, kind: ScoreReason["kind"]) =>
  line.reasons.some((r) => r.kind === kind);

/** The reason that explains a line best: perfect podium, then the winner, then the rest. */
export function mainReason(reasons: readonly ScoreReason[]): ScoreReason | null {
  const rank = (r: ScoreReason) =>
    r.kind === "perfect_podium"
      ? 0
      : r.kind === "exact"
        ? r.slot
        : r.kind === "on_podium"
          ? 4
          : r.kind === "flair"
            ? 5
            : 6;
  return reasons.reduce<ScoreReason | null>(
    (top, r) => (top === null || rank(r) < rank(top) ? r : top),
    null,
  );
}

/**
 * The average running total of the players on the given events, in that order (#1279). A player
 * without a line on an event counts for 0 there.
 */
export function averageCurve(
  eventIds: readonly string[],
  lines: readonly { eventId: string; points: number }[],
  players: number,
): number[] {
  const sums = new Map<string, number>();
  for (const l of lines) sums.set(l.eventId, (sums.get(l.eventId) ?? 0) + l.points);
  let total = 0;
  return eventIds.map((id) => {
    total += players > 0 ? (sums.get(id) ?? 0) / players : 0;
    return Math.round(total * 10) / 10;
  });
}

/** The figures of the profile (#384), from the player's computed predictions of the season. */
export function seasonStats(lines: readonly SeasonLine[], predictions: number): SeasonStats {
  const ordered = [...lines].sort(byDate);
  let run = 0;
  let bestStreak = 0;
  let total = 0;
  const curve: CurvePoint[] = [];
  for (const line of ordered) {
    run = line.points > 0 ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
    total += line.points;
    curve.push({
      eventId: line.eventId,
      startsAt: line.eventStartsAt,
      discipline: line.discipline,
      gender: line.gender,
      points: line.points,
      total,
      reason: line.points > 0 ? mainReason(line.reasons) : null,
    });
  }

  const best = ordered.reduce<SeasonLine | null>(
    (top, line) => (line.points > (top?.points ?? 0) ? line : top),
    null,
  );
  const oddsOf = (line: SeasonLine) => {
    const all = line.reasons.flatMap((r) => (r.kind === "odds" ? [r.odds] : []));
    return all.length ? Math.max(...all) : null;
  };

  const scored = ordered.filter((l) => l.points > 0).length;
  return {
    predictions,
    perfectPodiums: ordered.filter((l) => has(l, "perfect_podium")).length,
    winners: ordered.filter((l) => l.reasons.some((r) => r.kind === "exact" && r.slot === 1))
      .length,
    successRate: ordered.length ? Math.round((scored / ordered.length) * 100) : 0,
    bestStreak,
    curve,
    bestShot: best ? { ...best, perfect: has(best, "perfect_podium"), odds: oddsOf(best) } : null,
  };
}
