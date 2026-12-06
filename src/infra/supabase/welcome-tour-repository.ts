import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { WelcomeTourRepository } from "@/application/welcome-tour";

const fail = (): never => {
  throw new UseCaseError("PROFILE_UNAVAILABLE");
};

/** The client must carry the player's session: the marker lives in their private details row. */
export function createSupabaseWelcomeTourRepository(client: SupabaseClient): WelcomeTourRepository {
  return {
    async seenAt(userId) {
      const { data, error } = await client
        .from("player_details")
        .select("welcome_tour_seen_at")
        .eq("profile_id", userId)
        .maybeSingle<{ welcome_tour_seen_at: string | null }>();
      if (error) fail();
      return data?.welcome_tour_seen_at ? new Date(data.welcome_tour_seen_at) : null;
    },

    async markSeen(userId, at) {
      // Only this column is written: the other details stay as they are.
      const { error } = await client
        .from("player_details")
        .upsert({ profile_id: userId, welcome_tour_seen_at: at.toISOString() });
      if (error) fail();
    },
  };
}
