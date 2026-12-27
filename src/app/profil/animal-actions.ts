"use server";

import { revalidatePath } from "next/cache";

import { UseCaseError, type ErrorCode } from "@/application/errors";
import { markAnimalsSeen, wearAnimal } from "@/application/new-animals";
import { createSupabaseNewAnimalRepository, createSupabaseOutfitRepository } from "@/infra";

import { publicDataChanged } from "../public-data";
import { getCurrentUser, getSessionClient } from "../session";

async function ports() {
  const client = await getSessionClient();
  return {
    outfits: createSupabaseOutfitRepository(client),
    newAnimals: createSupabaseNewAnimalRepository(client),
  };
}

/** « Le porter » on the announcement of a new animal (#2586). */
export async function wearAnimalAction(
  animal: string,
  shown: string[],
): Promise<{ error?: ErrorCode }> {
  const user = await getCurrentUser();
  if (!user) return { error: "PROFILE_UNAVAILABLE" };
  try {
    await wearAnimal(await ports()).execute({ userId: user.userId, animal, shown });
  } catch (error) {
    if (error instanceof UseCaseError) return { error: error.code };
    throw error;
  }
  revalidatePath("/profil");
  publicDataChanged("player");
  return {};
}

/** « Garder »: the announcement is stored as seen; if it cannot be, it comes back next visit. */
export async function keepAnimalAction(shown: string[]): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  try {
    await markAnimalsSeen(await ports()).execute({ animals: shown });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
  }
}
