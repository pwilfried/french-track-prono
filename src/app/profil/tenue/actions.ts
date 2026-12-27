"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { markAnimalsSeen } from "@/application/new-animals";
import { saveOutfit } from "@/application/save-outfit";
import type { OutfitEditorState } from "@/components/profile/outfit-editor";
import { validateOutfit } from "@/domain/outfit";
import { createSupabaseNewAnimalRepository, createSupabaseOutfitRepository } from "@/infra";

import { formText } from "../../form-data";
import { publicDataChanged } from "../../public-data";
import { getCurrentUser, getSessionClient } from "../../session";

/** The player saves their outfit (#2581); the use case and the database check what they won. */
export async function saveOutfitAction(
  previous: OutfitEditorState,
  data: FormData,
): Promise<OutfitEditorState> {
  const user = await getCurrentUser();
  if (!user) redirect("/connexion?next=/profil/tenue");

  const outfit = {
    animal: formText(data, "animal"),
    pattern: formText(data, "pattern"),
    color: formText(data, "color"),
    patternColor: formText(data, "patternColor"),
    number: formText(data, "number"),
    accessory: formText(data, "accessory"),
  };
  try {
    const client = await getSessionClient();
    await saveOutfit({ outfits: createSupabaseOutfitRepository(client) }).execute({
      userId: user.userId,
      outfit,
    });
    // An animal chosen here is known: the profile does not announce it (#2586).
    await markAnimalsSeen({ newAnimals: createSupabaseNewAnimalRepository(client) }).execute({
      animals: [outfit.animal],
    });
  } catch (error) {
    // Only known error codes are expected here; anything else is a bug and stays visible.
    if (error instanceof UseCaseError) return { saved: previous.saved, error: error.code };
    throw error;
  }
  // The bib shows in the header, the profile and the cached rankings (#824).
  revalidatePath("/profil");
  publicDataChanged("player");
  const checked = validateOutfit(outfit);
  return { saved: checked.ok ? checked.outfit : previous.saved };
}
