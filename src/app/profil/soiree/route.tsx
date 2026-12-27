import { UseCaseError } from "@/application/errors";
import { getProfile } from "@/application/get-profile";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { createSupabaseOutfitRepository, createSupabaseProfileRepository } from "@/infra";

import { cardToShare } from "@/domain/evening-card";

import { getSessionClient, getVerifiedUser } from "../../session";
import { eveningCardImage } from "./evening-card-image";
import { loadEveningCard } from "./evening-card-data";

/** Where the card sends people: the app's address, without the scheme. */
const site = () => new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").host;

/**
 * « Ma soirée » (#1353): the signed-in player's last evening as a story image (1080 × 1920). No
 * address of its own: the player's session says whose card it is, so no one reads another's.
 */
export async function GET() {
  const user = await getVerifiedUser();
  if (!user) return new Response(null, { status: 401 });
  const client = await getSessionClient();
  const profile = await getProfile({
    profiles: createSupabaseProfileRepository(client),
  }).execute({ userId: user.userId });
  if (!profile) return new Response(null, { status: 404 });

  const card = await loadEveningCard(
    { userId: user.userId, pseudo: profile.pseudo, bib: profile.bib },
    new Date(),
    true,
  );
  if (!card) return new Response(null, { status: 404 });
  let outfit;
  try {
    outfit = await createSupabaseOutfitRepository(client).find(user.userId);
  } catch (error) {
    if (error instanceof UseCaseError) return new Response(null, { status: 503 });
    throw error;
  }
  return eveningCardImage(cardToShare(card), outfit ?? DEFAULT_OUTFIT, site());
}
