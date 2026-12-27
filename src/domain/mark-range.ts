import { formatMark, parseMark, type DisciplineFamily, type MarkUnit } from "./discipline";

/** The plausible marks of a discipline, bounds included, in its unit (seconds, metres, points). */
export type MarkRange = { min: number; max: number };

/**
 * A typical mark per family, then per known discipline, shown greyed in an empty mark field (#927).
 * The plausible marks themselves live in the database (`disciplines.mark_min` and `mark_max`,
 * #2379): they come with the discipline.
 */
const FAMILY_EXAMPLE: Record<DisciplineFamily, { unit: MarkUnit; mark: number }> = {
  sprint: { unit: "time", mark: 10.85 },
  hurdles: { unit: "time", mark: 13.2 },
  relay: { unit: "time", mark: 38.2 },
  middle: { unit: "time", mark: 241.2 },
  long: { unit: "time", mark: 795 },
  horizontal_jumps: { unit: "distance", mark: 7.45 },
  vertical_jumps: { unit: "distance", mark: 1.95 },
  throws: { unit: "distance", mark: 62.4 },
  combined: { unit: "points", mark: 8250 },
};

const EXAMPLE: Record<string, { unit: MarkUnit; mark: number }> = {
  "100 m": { unit: "time", mark: 10.85 },
  "200 m": { unit: "time", mark: 21.8 },
  "400 m": { unit: "time", mark: 48.5 },
  "100 m haies": { unit: "time", mark: 12.9 },
  "110 m haies": { unit: "time", mark: 13.4 },
  "400 m haies": { unit: "time", mark: 49.8 },
  "800 m": { unit: "time", mark: 105.5 },
  "1500 m": { unit: "time", mark: 215.2 },
  "3000 m steeple": { unit: "time", mark: 500 },
  "5000 m": { unit: "time", mark: 800 },
  "10 000 m": { unit: "time", mark: 1650 },
  Marathon: { unit: "time", mark: 7590 },
  "Relais 4x100 m": { unit: "time", mark: 38.2 },
  "Relais 4x400 m": { unit: "time", mark: 180.5 },
  "Relais mixte 4x100 m": { unit: "time", mark: 40.5 },
  "Relais mixte 4x400 m": { unit: "time", mark: 191.2 },
  "Saut en longueur": { unit: "distance", mark: 8.15 },
  "Triple saut": { unit: "distance", mark: 17.2 },
  "Saut en hauteur": { unit: "distance", mark: 2.3 },
  "Saut à la perche": { unit: "distance", mark: 5.8 },
  "Lancer du poids": { unit: "distance", mark: 21.5 },
  "Lancer du disque": { unit: "distance", mark: 67 },
  "Lancer du marteau": { unit: "distance", mark: 78 },
  Javelot: { unit: "distance", mark: 85 },
  Heptathlon: { unit: "points", mark: 6500 },
  Décathlon: { unit: "points", mark: 8250 },
};

/**
 * A typical mark of the discipline, written like athletics: "10.85", "3:35.20", "1.95", "8250";
 * the middle of the range when the app knows none inside it.
 */
export function markExample(
  unit: MarkUnit,
  range: MarkRange,
  family?: DisciplineFamily,
  discipline?: string,
): string {
  const known = [
    discipline ? EXAMPLE[discipline] : undefined,
    family && FAMILY_EXAMPLE[family],
  ].find((e) => e && e.unit === unit && isInRange(e.mark, range));
  return formatMark(known?.mark ?? (range.min + range.max) / 2, unit);
}

/** Every mark the database stores is under it (`predictions_marks_bounded`). */
const MARK_CEILING = 100000;

const isWholeHundredth = (value: number) =>
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6 * Math.max(1, value);

/** Bounds the admin can set (#2379); the database checks the same (`disciplines_marks_check`). */
export function isValidRange({ min, max }: MarkRange): boolean {
  return (
    min > 0 && min < max && max < MARK_CEILING && isWholeHundredth(min) && isWholeHundredth(max)
  );
}

/** The marks on file of a discipline: how many were read, and their extremes. */
export type MarksOnFile = { count: number; lowest: number; highest: number };

/** Under this many marks, their extremes say little of the discipline. */
const ENOUGH_MARKS = 10;

/** The step a bound is rounded to, from how large it is: 0.10 m, 0.50 s, 5 s, 1 min, 50 points. */
function stepOf(value: number, unit: MarkUnit): number {
  if (unit === "points") return 50;
  if (unit === "distance") return 0.1;
  if (value < 60) return 0.5;
  return value < 600 ? 5 : value < 3600 ? 10 : 60;
}

/**
 * The bounds the marks on file suggest (#2379): their extremes with 5 % more on each side, rounded
 * outwards; null without enough marks.
 */
export function suggestedRange(marks: MarksOnFile, unit: MarkUnit): MarkRange | null {
  if (marks.count < ENOUGH_MARKS) return null;
  const rounded = (value: number, round: (n: number) => number) => {
    const step = stepOf(value, unit);
    // 1e-9: 2.1 / 0.1 is 21.000000000000004, which must stay 21.
    const steps = round === Math.ceil ? value / step - 1e-9 : value / step + 1e-9;
    return Math.round(round(steps) * step * 100) / 100;
  };
  const range = {
    min: rounded(marks.lowest * 0.95, Math.floor),
    max: rounded(marks.highest * 1.05, Math.ceil),
  };
  return isValidRange(range) ? range : null;
}

/** True for a finite mark inside the range, bounds included. */
export function isInRange(value: number, range: MarkRange): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}

export type MarkProblem = "bad_mark" | "out_of_range";

/** "4,02" or "4.02" read as minutes and seconds (4:02), the way a player writes a 1500 m. */
function asMinutes(text: string): number | null {
  const parts = /^\s*(\d{1,3})[.,]([0-5]\d)\s*$/.exec(text);
  return parts ? Number(parts[1]) * 60 + Number(parts[2]) : null;
}

/**
 * A typed mark read in the unit of its discipline: its value, or why it cannot be one of `range`. A time like
 * "4,02" reads as 4.02 s, or as 4:02 when only that is plausible (a 1500 m, #935). `kept`: the mark
 * already saved, accepted even out of bounds set since (#2552).
 */
export function readMark(
  text: string,
  unit: MarkUnit,
  range: MarkRange,
  kept: number | null = null,
): number | MarkProblem {
  const accepted = (mark: number) => isInRange(mark, range) || mark === kept;
  const value = parseMark(text, unit);
  if (value === null) return "bad_mark";
  if (accepted(value)) return value;
  const minutes = unit === "time" ? asMinutes(text) : null;
  return minutes !== null && accepted(minutes) ? minutes : "out_of_range";
}

/** How a mark of the range is written: ss.cc, m:ss.cc or h:mm:ss for a time, m.cc, points. */
export type MarkFormat = "seconds" | "minutes" | "hours" | "metres" | "points";

/** The way a player writes a mark of the range: a 100 m in seconds, a 1500 m in minutes. */
export function markFormat(unit: MarkUnit, range: MarkRange): MarkFormat {
  if (unit === "points") return "points";
  if (unit === "distance") return "metres";
  if (range.min < 60) return "seconds";
  return range.min < 3600 ? "minutes" : "hours";
}

/** Longest mark a player may type: "2:05:30.00", "8 125 pts", "17,92 m" all fit. */
export const MARK_MAX_LENGTH = 12;

/** The keyboard for a mark: digits only for points, a colon too for races written in minutes. */
export function markInputMode(
  unit: MarkUnit,
  family?: DisciplineFamily,
): "numeric" | "decimal" | "text" {
  if (unit === "points") return "numeric";
  if (unit === "distance") return "decimal";
  return family === "sprint" || family === "hurdles" ? "decimal" : "text";
}
