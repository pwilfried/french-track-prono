/** A round whose end is over by more than this has not been closed by the job (it runs every minute). */
export const STUCK_AFTER_MINUTES = 5;

/** A round is stuck when its end passed more than 5 minutes ago and it is still open (#1314). */
export function isRoundStuck(roundEndsAt: string, now: Date): boolean {
  return now.getTime() - Date.parse(roundEndsAt) > STUCK_AFTER_MINUTES * 60_000;
}
