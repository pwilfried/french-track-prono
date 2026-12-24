import type { SupabaseClient } from "@supabase/supabase-js";

import { awardSeasonTrophies } from "@/application/trophies";
import {
  createSupabaseGameMomentRepository,
  createSupabaseRankingRepository,
  createSupabaseSeasonRepository,
  createSupabaseTrophyRepository,
} from "@/infra";

import { currentCompetitionDay } from "../../competition";

/**
 * Draws the trophies of a season again, with the admin's session (#822): by hand, or right after
 * an exclusion and its undo (#1316), so the podium follows at once.
 */
export function redrawSeason(client: SupabaseClient, season: number) {
  return awardSeasonTrophies({
    trophies: createSupabaseTrophyRepository(client),
    ranking: createSupabaseRankingRepository(client),
    seasons: createSupabaseSeasonRepository(client),
    today: currentCompetitionDay,
    gameMoments: createSupabaseGameMomentRepository(client),
  }).execute({ season });
}
