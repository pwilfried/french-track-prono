import type { ResultLine } from "./event";
import type { Podium } from "./podium-draft";
import { competitionDay } from "./competition";
import type { ScoreReason } from "./scoring";

/** How one pick of a podium turned out: right place, on the podium elsewhere, off it, or not known yet. */
export type PickHit = "exact" | "misplaced" | "missed" | "pending";

/**
 * The outcome of each pick (1st, 2nd, 3rd) against the official result (#387). Tied athletes share
 * a rank, so a pick is exact when the athlete's rank is its slot. No result yet: all pending.
 */
export function pickHits(podium: Podium, results: Pick<ResultLine, "athleteId" | "rank">[]) {
  if (results.length === 0) return ["pending", "pending", "pending"] as PickHit[];
  const rankOf = new Map(results.map((r) => [r.athleteId, r.rank]));
  return [podium.first, podium.second, podium.third].map((athleteId, i): PickHit => {
    const rank = rankOf.get(athleteId);
    if (rank === i + 1) return "exact";
    return rank !== undefined && rank <= 3 ? "misplaced" : "missed";
  });
}

/** The official rank of each pick (1st, 2nd, 3rd); null for an athlete without one (#1347). */
export function pickPlaces(
  podium: Podium,
  results: Pick<ResultLine, "athleteId" | "rank">[],
): (number | null)[] {
  const rankOf = new Map(results.map((r) => [r.athleteId, r.rank]));
  return [podium.first, podium.second, podium.third].map((id) => rankOf.get(id) ?? null);
}

/**
 * The lines grouped by evening (#1347), in the order given: an evening is a competition day, the
 * night until 6 am still in the evening before.
 */
export function byEvening<T extends { startsAt: string }>(
  lines: T[],
): { day: string; lines: T[] }[] {
  const groups: { day: string; lines: T[] }[] = [];
  for (const line of lines) {
    const day = competitionDay(line.startsAt);
    const last = groups.at(-1);
    if (last?.day === day) last.lines.push(line);
    else groups.push({ day, lines: [line] });
  }
  return groups;
}

/**
 * What a scored podium is about, in one line (#1347): a perfect podium; else the athletes on the
 * podium, how many at their place; else nobody on it.
 */
export type ScoreHeadline =
  { kind: "perfect" } | { kind: "podium"; onPodium: number; exact: number } | { kind: "none" };

export function scoreHeadline(reasons: ScoreReason[]): ScoreHeadline {
  if (reasons.some((r) => r.kind === "perfect_podium")) return { kind: "perfect" };
  const exact = reasons.filter((r) => r.kind === "exact").length;
  const onPodium = exact + reasons.filter((r) => r.kind === "on_podium").length;
  return onPodium > 0 ? { kind: "podium", onPodium, exact } : { kind: "none" };
}
