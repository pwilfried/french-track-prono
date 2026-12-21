import type { SupabaseClient } from "@supabase/supabase-js";

import type { ClubRankingSettingsRepository } from "@/application/club-ranking-settings";
import { UseCaseError } from "@/application/errors";

/**
 * The minimum of players of the club ranking (#1321): `club_ranking_settings`, readable by
 * everyone; set through `admin_set_club_min_players`, which refuses a player and writes the
 * admin log line.
 */
export function createSupabaseClubRankingSettingsRepository(
  client: SupabaseClient,
): ClubRankingSettingsRepository {
  return {
    async minPlayers() {
      const { data, error } = await client
        .from("club_ranking_settings")
        .select("min_players")
        .single<{ min_players: number }>();
      if (error || !data) throw new UseCaseError("CLUB_MIN_PLAYERS_UNAVAILABLE");
      return data.min_players;
    },
    async setMinPlayers(minPlayers) {
      const { error } = await client.rpc("admin_set_club_min_players", { p_min: minPlayers });
      if (!error) return;
      if (error.code === "42501") throw new UseCaseError("NOT_ADMIN");
      if (error.code === "22023") throw new UseCaseError("CLUB_MIN_PLAYERS_INVALID");
      throw new UseCaseError("CLUB_MIN_PLAYERS_UNAVAILABLE");
    },
  };
}
