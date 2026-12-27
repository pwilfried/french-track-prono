/** A suspension as the admin gives it (#2380): its length and its reason, checked in SQL too. */

export const SUSPENSION_LENGTHS = ["7_days", "30_days", "for_good"] as const;
export type SuspensionLength = (typeof SUSPENSION_LENGTHS)[number];

const DAYS: Record<SuspensionLength, number | null> = {
  "7_days": 7,
  "30_days": 30,
  for_good: null,
};

export const SANCTION_REASON_MAX = 200;

/** The reason without its stray spaces; null when it is empty or too long. */
export function sanctionReason(text: string): string | null {
  const reason = text.trim();
  return reason.length >= 1 && reason.length <= SANCTION_REASON_MAX ? reason : null;
}

/** When a suspension given now ends; null for good. */
export function suspensionEnd(length: SuspensionLength, now: Date): Date | null {
  const days = DAYS[length];
  return days === null ? null : new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
