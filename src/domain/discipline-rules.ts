import type { MarkUnit } from "./discipline";

/** What the admin sets for a discipline (#1320); both change the points. */
export type DisciplineRules = {
  /** Largest gap (seconds, metres or points) for a predicted mark to count as right. */
  tolerance: number;
  /** Largest gap to the winner's mark for the joker « Chrono » to pay, in the same unit. */
  chronoMargin: number;
};

/**
 * The tolerance and the margin a competition is scored with: values of its scale, under a key per
 * discipline (`competition_scale()`, #1309). Null for a discipline the scale does not know.
 */
export function disciplineRulesOf(
  scale: Readonly<Record<string, number>>,
  discipline: string,
): DisciplineRules | null {
  const tolerance = scale[`tolerance:${discipline}`];
  const chronoMargin = scale[`chrono_margin:${discipline}`];
  return tolerance === undefined || chronoMargin === undefined ? null : { tolerance, chronoMargin };
}

/** The largest gap of each unit; the database checks the same (`disciplines_gaps_check`). */
export const MAX_GAP: Record<MarkUnit, number> = { time: 300, distance: 5, points: 500 };

/** A tolerance or a margin the admin can set: whole hundredths, as marks are compared. */
export function isValidGap(gap: number, unit: MarkUnit): boolean {
  const hundredths = gap * 100;
  return (
    hundredths >= 1 - 1e-6 &&
    gap <= MAX_GAP[unit] &&
    Math.abs(hundredths - Math.round(hundredths)) < 1e-6
  );
}
