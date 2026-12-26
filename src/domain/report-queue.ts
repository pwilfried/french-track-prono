/**
 * The reports the admin handles one after another (#1925). « emoji » and « message » are the
 * reactions and the preset messages of a league's feed. The database checks the same lists
 * (admin_decide_report).
 */
export const REPORT_KINDS = ["league", "emoji", "message", "pseudo"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/**
 * Each one but « dismiss » renames the league or the player, or hides the reaction; « warn » and
 * « suspend » (7 days) sanction the author too, « content » nobody.
 */
export const REPORT_DECISIONS = ["warn", "suspend", "content", "dismiss"] as const;
export type ReportDecision = (typeof REPORT_DECISIONS)[number];

/** What the choice depends on: who the author is, and what they did before. */
export type ReportAuthor = {
  /** Never sanctioned nor renamed. */
  isAdmin: boolean;
  /** Suspended now. */
  suspended: boolean;
  /** The team gave them the pseudo they have. */
  provisional: boolean;
  warnings: number;
  suspensions: number;
};

/** What the admin can decide, the proposed one first, « Rien à reprocher » last. */
export function reportDecisions(kind: ReportKind, author: ReportAuthor): ReportDecision[] {
  if (kind === "pseudo")
    return author.isAdmin || author.provisional ? ["dismiss"] : ["warn", "dismiss"];
  if (author.isAdmin) return ["content", "dismiss"];
  if (author.suspended) return ["warn", "dismiss"];
  const again = author.warnings + author.suspensions > 0;
  return again ? ["suspend", "warn", "dismiss"] : ["warn", "suspend", "dismiss"];
}
