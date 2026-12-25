import type { MarkRange } from "@/domain/mark-range";

/** The plausible marks as `disciplines` stores them; numeric columns may come back as text. */
export type MarkRangeRow = { mark_min: number | string; mark_max: number | string };

export const toMarkRange = (row: MarkRangeRow): MarkRange => ({
  min: Number(row.mark_min),
  max: Number(row.mark_max),
});
