import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseBadgeLevelRepository } from "@/infra";

import { playerSeason } from "./player-season";

/** The ports of the badges, for the profile and the action that stores the levels seen. */
export function badgePorts(client: SupabaseClient) {
  return {
    season: playerSeason(client),
    levels: createSupabaseBadgeLevelRepository(client),
  };
}
