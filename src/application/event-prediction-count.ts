/**
 * Port: how many players predicted an event, for the admin checklist (#1611), before the lock
 * too. Real adapter = Supabase (the admin's own session, one SQL count), fake = in memory.
 * Refusals are UseCaseErrors: NOT_ADMIN, RESULTS_UNAVAILABLE.
 */
export interface EventPredictionCounter {
  count(eventId: string): Promise<number>;
}
