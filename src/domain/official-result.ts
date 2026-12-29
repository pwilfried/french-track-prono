import { podiumFromPerformances, type Performance } from "./performance";
import type { OfficialLine } from "./scoring";

/**
 * An official podium as the admin types it: athletes all different, ranks 1 to 3 with standard
 * competition ranking (tied athletes share a rank and the next rank is skipped: 1-1-3, 1-2-2, 1-1-1
 * are valid, 1-2-2-3 or 2-3-4 are not). One or two athletes only are enough (#2382): the last
 * places stay empty, never one before them (1-3 is refused).
 */
export function isValidOfficialPodium(lines: OfficialLine[]): boolean {
  if (lines.length === 0) return false;
  if (new Set(lines.map((l) => l.athleteId)).size !== lines.length) return false;
  if (lines.some((l) => !l.athleteId)) return false;
  return lines.every(
    (line) =>
      Number.isInteger(line.rank) &&
      line.rank >= 1 &&
      line.rank <= 3 &&
      lines.filter((other) => other.rank < line.rank).length === line.rank - 1,
  );
}

/**
 * The ranks from 1 to `last` nobody took. A rank skipped because of a tie is not empty: with two
 * athletes tied first, rank 2 is skipped and only rank 3 can be empty.
 */
export function emptyRanks(lines: { rank: number }[], last: number): number[] {
  return Array.from({ length: Math.max(0, last) }, (_, n) => n + 1).filter(
    (rank) =>
      !lines.some((line) => line.rank === rank) &&
      lines.filter((line) => line.rank < rank).length < rank,
  );
}

/** The podium places nobody took (#2382): the place earns nothing. */
export function emptyPodiumRanks(lines: OfficialLine[]): number[] {
  return emptyRanks(lines, 3);
}

export type SheetPodiumState = "complete" | "incomplete" | "nobody" | "invalid";

/**
 * What a results sheet makes of the podium (#2382). « Incomplete »: one or two athletes ranked, the
 * whole field told; it counts after a warning. A finisher without a podium place then means a place
 * was forgotten or skipped (1, 2, 4): invalid. « Nobody »: no finisher, the event is cancelled instead.
 */
export function sheetPodiumState(lines: Performance[]): SheetPodiumState {
  const finishers = lines.filter((line) => line.status === "ok").length;
  if (finishers === 0) return "nobody";
  const podium = podiumFromPerformances(lines);
  if (!isValidOfficialPodium(podium)) return "invalid";
  if (emptyPodiumRanks(podium).length === 0) return "complete";
  return finishers > podium.length ? "invalid" : "incomplete";
}
