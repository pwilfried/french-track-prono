import { gamePulse, type GamePulse, type GamePulseCounts } from "@/domain/admin-dashboard";

/**
 * Port: the counts of the game pulse (#1293). Real adapter = Supabase (`admin_game_pulse()`, the
 * admin's own session), fake = in memory. A caller who is not an admin gets UseCaseError NOT_ADMIN;
 * a failed read, GAME_PULSE_UNAVAILABLE.
 */
export interface GamePulseReader {
  read(): Promise<GamePulseCounts>;
}

/** The « Pouls du jeu » block of the dashboard: counts from the database, never a list of players. */
export function getGamePulse(ports: { pulse: GamePulseReader }) {
  return {
    async execute(): Promise<GamePulse> {
      return gamePulse(await ports.pulse.read());
    },
  };
}
