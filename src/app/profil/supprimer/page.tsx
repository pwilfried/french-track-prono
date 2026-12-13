import { redirect } from "next/navigation";

import { BackHeader } from "@/components/game/back-header";

import { messages } from "../../messages.fr";
import { getCurrentUser } from "../../session";
import { DeleteForm } from "./delete-form";

export default async function DeleteAccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/supprimer")}`);

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-4">
      <BackHeader
        href="/profil/reglages"
        label={messages.editProfile.cancel}
        title={messages.deleteAccount.title}
        subtitle={messages.deleteAccount.subtitle}
      />
      <div>
        <DeleteForm />
      </div>
    </main>
  );
}
