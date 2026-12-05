import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { SeasonRepository } from "@/application/season";

/**
 * The cutover of the season (#1225): `season_settings`, readable by everyone; set through
 * `admin_set_season_cutover`, which refuses a player and writes the admin log line.
 */
export function createSupabaseSeasonRepository(client: SupabaseClient): SeasonRepository {
  return {
    async cutover() {
      const { data, error } = await client
        .from("season_settings")
        .select("cutover_month, cutover_day")
        .single<{ cutover_month: number; cutover_day: number }>();
      if (error || !data) throw new UseCaseError("SEASON_UNAVAILABLE");
      return { month: data.cutover_month, day: data.cutover_day };
    },
    async setCutover(cutover) {
      const { error } = await client.rpc("admin_set_season_cutover", {
        p_month: cutover.month,
        p_day: cutover.day,
      });
      if (!error) return;
      if (error.code === "42501") throw new UseCaseError("NOT_ADMIN");
      if (error.code === "22023") throw new UseCaseError("SEASON_CUTOVER_INVALID");
      throw new UseCaseError("SEASON_UNAVAILABLE");
    },
  };
}
