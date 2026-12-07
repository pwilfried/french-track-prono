import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { GamePulseReader } from "@/application/game-pulse";

type Row = {
  evening_predictors: number;
  evening_players: number;
  prior_predictors: number;
  prior_players: number;
  evening_predictions: number;
  evening_finals: number;
  active_week: number;
  active_prior_week: number;
  new_week: number;
  new_prior_week: number;
  leagues_week: number;
  manager_teams: number;
  mercatos_open: number;
};

/** The client must carry the admin's session: `admin_game_pulse()` checks who calls it. */
export function createSupabaseGamePulseReader(client: SupabaseClient): GamePulseReader {
  return {
    async read() {
      const { data, error } = await client.rpc("admin_game_pulse");
      if (error) {
        throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "GAME_PULSE_UNAVAILABLE", {
          cause: error.code,
        });
      }
      const row = (data as Row[] | null)?.[0];
      if (!row) throw new UseCaseError("GAME_PULSE_UNAVAILABLE");
      return {
        eveningPredictors: Number(row.evening_predictors),
        eveningPlayers: Number(row.evening_players),
        priorPredictors: Number(row.prior_predictors),
        priorPlayers: Number(row.prior_players),
        eveningPredictions: Number(row.evening_predictions),
        eveningFinals: Number(row.evening_finals),
        activeWeek: Number(row.active_week),
        activePriorWeek: Number(row.active_prior_week),
        newWeek: Number(row.new_week),
        newPriorWeek: Number(row.new_prior_week),
        leaguesWeek: Number(row.leagues_week),
        managerTeams: Number(row.manager_teams),
        mercatosOpen: Number(row.mercatos_open),
      };
    },
  };
}
