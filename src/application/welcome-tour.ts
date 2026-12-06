/**
 * Port: when the player left the welcome tour (#1340). Real adapter = Supabase (their private
 * details row), fake = in memory.
 */
export interface WelcomeTourRepository {
  /** Null while the player has not left the tour. */
  seenAt(userId: string): Promise<Date | null>;
  markSeen(userId: string, at: Date): Promise<void>;
}

/** Whether the tour is shown: once, until the player leaves it; again when asked from the settings. */
export function showWelcomeTour(ports: { tours: WelcomeTourRepository }) {
  return {
    async execute(input: { userId: string; replay: boolean }): Promise<boolean> {
      if (input.replay) return true;
      return (await ports.tours.seenAt(input.userId)) === null;
    },
  };
}

/** « Passer » or a way out of the last card: the tour no longer opens by itself. */
export function finishWelcomeTour(ports: { tours: WelcomeTourRepository }) {
  return {
    async execute(input: { userId: string; now: Date }): Promise<void> {
      if ((await ports.tours.seenAt(input.userId)) !== null) return;
      await ports.tours.markSeen(input.userId, input.now);
    },
  };
}
