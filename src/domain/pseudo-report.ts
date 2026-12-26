/** Why a player reports a pseudo (#2388): no free text. Same list as the database. */
export const PSEUDO_REPORT_REASONS = ["offensive", "impersonation", "advertising"] as const;
export type PseudoReportReason = (typeof PSEUDO_REPORT_REASONS)[number];

export const isPseudoReportReason = (value: unknown): value is PseudoReportReason =>
  PSEUDO_REPORT_REASONS.some((reason) => reason === value);
