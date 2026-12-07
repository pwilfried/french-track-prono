/**
 * The counts behind the « Pouls du jeu » block of the back-office dashboard (#1293), as read by
 * `admin_game_pulse()`: counts only, never a player. The evening is the last day with events that
 * started (Paris time); the prior evening, the day with events before it; a week, the last 7 days.
 */
export type GamePulseCounts = {
  /** Players who predicted at least one event of the last evening. */
  eveningPredictors: number;
  /** Players active on the 7 days up to the end of the last evening, its predictors included. */
  eveningPlayers: number;
  priorPredictors: number;
  priorPlayers: number;
  eveningPredictions: number;
  eveningFinals: number;
  activeWeek: number;
  activePriorWeek: number;
  newWeek: number;
  newPriorWeek: number;
  leaguesWeek: number;
  managerTeams: number;
  mercatosOpen: number;
};

/** A game where nothing happened yet. */
export const ZERO_PULSE: GamePulseCounts = {
  eveningPredictors: 0,
  eveningPlayers: 0,
  priorPredictors: 0,
  priorPlayers: 0,
  eveningPredictions: 0,
  eveningFinals: 0,
  activeWeek: 0,
  activePriorWeek: 0,
  newWeek: 0,
  newPriorWeek: 0,
  leaguesWeek: 0,
  managerTeams: 0,
  mercatosOpen: 0,
};

export type GamePulse = {
  /** Rounded percentage of the active players who played the last evening; change in points. */
  turnout: { share: number | null; change: number | null };
  active: { count: number; change: number };
  newPlayers: { count: number; change: number };
  leagues: number;
  manager: { teams: number; mercatos: number };
  predictions: { count: number; finals: number };
};

const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : null;

/** The six tiles of the game pulse, with their trends (#1293). */
export function gamePulse(counts: GamePulseCounts): GamePulse {
  const evening = share(counts.eveningPredictors, counts.eveningPlayers);
  const prior = share(counts.priorPredictors, counts.priorPlayers);
  return {
    turnout: {
      share: evening,
      change: evening !== null && prior !== null ? evening - prior : null,
    },
    active: { count: counts.activeWeek, change: counts.activeWeek - counts.activePriorWeek },
    newPlayers: { count: counts.newWeek, change: counts.newWeek - counts.newPriorWeek },
    leagues: counts.leaguesWeek,
    manager: { teams: counts.managerTeams, mercatos: counts.mercatosOpen },
    predictions: { count: counts.eveningPredictions, finals: counts.eveningFinals },
  };
}
