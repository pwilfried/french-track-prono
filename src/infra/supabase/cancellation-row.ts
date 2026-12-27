import type { CancelReason, Cancellation } from "@/domain/event-cancellation";

/** The columns of a cancelled event (#2302). */
export const CANCELLATION_COLUMNS = "cancel_reason, cancel_note";
export type CancellationRow = { cancel_reason: CancelReason | null; cancel_note: string | null };

export const toCancellation = (row: CancellationRow): Cancellation | null =>
  row.cancel_reason ? { reason: row.cancel_reason, note: row.cancel_note } : null;
