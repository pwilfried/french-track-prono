import { parseMark, type MarkUnit } from "./discipline";
import type { Performance } from "./performance";

/** The PB or the SB an athlete has without the event, in its discipline and on its surface. */
export type KnownRecord = {
  athleteId: string;
  kind: "pb" | "sb";
  mark: string;
  /** The mark as a number: seconds, metres or points. */
  value: number;
  /** YYYY-MM-DD, or null when unknown. */
  date: string | null;
};

/** A box « PB » or « SB » ticked with a mark that does not beat the known record. */
export type RecordGap = { athleteId: string; kind: "pb" | "sb"; mark: string; known: string };

/**
 * The boxes the known records contradict (#2396): the record stays, the admin is told. `day` is the
 * day of the event: a record set later proves nothing, and an SB only counts within its year.
 */
export function recordGaps(
  lines: Performance[],
  known: KnownRecord[],
  unit: MarkUnit,
  day: string,
): RecordGap[] {
  return lines.flatMap((line) => {
    const value = line.mark ? parseMark(line.mark, unit) : null;
    if (line.mark === null || value === null) return [];
    const { athleteId, mark } = line;
    return known
      .filter(
        (r) =>
          r.athleteId === athleteId &&
          line.records.includes(r.kind) &&
          (unit === "time" ? value > r.value : value < r.value) &&
          (r.date === null ||
            (r.date <= day && (r.kind === "pb" || r.date.slice(0, 4) === day.slice(0, 4)))),
      )
      .map((r) => ({ athleteId, kind: r.kind, mark, known: r.mark }));
  });
}
