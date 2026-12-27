import { redirect } from "next/navigation";

import { getProfile } from "@/application/get-profile";
import { OutfitEditor } from "@/components/profile/outfit-editor";
import { createSupabaseOutfitRepository, createSupabaseProfileRepository } from "@/infra";

import { getCurrentUser, getSessionClient } from "../../session";
import { saveOutfitAction } from "./actions";

/** « Ma tenue » (#2581): the singlet, the animal, the number and the accessory. */
export default async function OutfitPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/tenue")}`);
  const client = await getSessionClient();
  const profile = await getProfile({ profiles: createSupabaseProfileRepository(client) }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/tenue")}`);
  const outfits = createSupabaseOutfitRepository(client);
  const [outfit, unlocks] = await Promise.all([outfits.find(user.userId), outfits.myUnlocks()]);
  if (!outfit) redirect("/profil");

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <OutfitEditor userId={user.userId} saved={outfit} unlocks={unlocks} save={saveOutfitAction} />
    </main>
  );
}
