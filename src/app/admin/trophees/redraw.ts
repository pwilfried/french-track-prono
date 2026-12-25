import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";

import { UseCaseError } from "@/application/errors";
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

/** The trophies follow a ranking at once; a draw that fails is made again by the daily one (#1134). */
export async function redrawAtOnce(client: SupabaseClient, season: number) {
  try {
    await redrawSeason(client, season);
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
  }
  revalidatePath("/admin", "layout");
  revalidatePath("/profil");
  revalidatePath("/ligues", "layout");
  revalidatePath("/classement");
}
