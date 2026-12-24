import { getCommunity, type Community } from "@/application/community";
import { UseCaseError } from "@/application/errors";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import {
  createSupabaseCommunityRepository,
  createSupabaseFrenchTrackRepository,
  createSupabaseLeagueMomentRepository,
} from "@/infra";

import { loadMyLeagues, loadSeasonCutover } from "./competition";
import { getSessionClient } from "./session";

/** The latest moments of my leagues read to count their news of the last 24 hours (#1989). */
export const COMMUNITY_MOMENTS = 100;

/**
 * The « Dans ma communauté » block of the signed-in player (#673): the latest `momentLimit`
 * moments of all their leagues, the « Battez FrenchTrack » challenges of the season once computed,
 * the announcements and the polls. Null when it cannot be read.
 */
export async function loadCommunity(momentLimit: number): Promise<Community | null> {
  const [client, leagues, cutover] = await Promise.all([
    getSessionClient(),
    loadMyLeagues(),
    loadSeasonCutover(),
  ]);
  try {
    return await getCommunity({
      moments: createSupabaseLeagueMomentRepository(client),
      community: createSupabaseCommunityRepository(client),
      frenchTrack: createSupabaseFrenchTrackRepository(client),
    }).execute({
      leagues: leagues.map(({ id, name }) => ({ id, name })),
      momentLimit,
      year: challengeSeasonOf(new Date().toISOString(), cutover),
    });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}
