/** Why a final did not take place (#2302); « other » is written by the admin. */
export const CANCEL_REASONS = ["weather", "no_finisher", "withdrawn", "other"] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

/** The longest reason the admin writes; the database checks it too. */
export const MAX_CANCEL_NOTE = 80;

/** A final cancelled by the admin: nobody scores, the podiums stay. */
export type Cancellation = {
  reason: CancelReason;
  /** The reason as written, for « other » only. */
  note: string | null;
};

/** The cancellation asked for, or null when its reason is missing, unknown or too long. */
export function cancellationOf(reason: string, note: string): Cancellation | null {
  if (!(CANCEL_REASONS as readonly string[]).includes(reason)) return null;
  if (reason !== "other") return { reason: reason as CancelReason, note: null };
  const written = note.trim();
  return written && written.length <= MAX_CANCEL_NOTE ? { reason, note: written } : null;
}
