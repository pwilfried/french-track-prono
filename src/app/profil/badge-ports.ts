import type { SupabaseClient } from "@supabase/supabase-js";

import { createSupabaseBadgeLevelRepository, createSupabasePredictionRepository } from "@/infra";

import { publicDisciplines, publicEventReader } from "../public-data";
import { playerRanking } from "../player-ranking";

/** The ports of the badges, for the profile and the action that stores the levels seen. */
export function badgePorts(client: SupabaseClient) {
  return {
    ranking: playerRanking(client),
    predictions: createSupabasePredictionRepository(client),
    events: publicEventReader(),
    disciplines: publicDisciplines(),
    levels: createSupabaseBadgeLevelRepository(client),
  };
}
