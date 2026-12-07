import { redirect } from "next/navigation";

import { listDisciplines } from "@/application/disciplines";
import { getProfile } from "@/application/get-profile";
import { getPlayerDetails } from "@/application/player-details";
import { BackLink } from "./back-link";
import { AccountHero } from "@/components/account/account-hero";
import {
  createSupabaseDisciplineRepository,
  createSupabasePlayerDetailsRepository,
  createSupabaseProfileRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import { getCurrentUser, getSessionClient } from "../../session";
import { findClubsAction } from "../../club-actions";
import { editProfileAction } from "./actions";
import { EditProfileForm } from "./edit-profile-form";

/** The player changes their pseudo, bib, sex, disciplines and club (#341, #537). */
export default async function EditProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string | string[] }>;
}) {
  const { section } = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/modifier")}`);
  const client = await getSessionClient();
  const profile = await getProfile({ profiles: createSupabaseProfileRepository(client) }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/modifier")}`);
  const [details, disciplines] = await Promise.all([
    getPlayerDetails({ details: createSupabasePlayerDetailsRepository(client) }).execute({
      userId: user.userId,
    }),
    listDisciplines({ disciplines: createSupabaseDisciplineRepository(client) }).execute(),
  ]);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <BackLink fallback="/profil/reglages" label={messages.editProfile.back} />
      <AccountHero title={messages.editProfile.title} subtitle={messages.editProfile.subtitle} />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-5">
        <EditProfileForm
          save={editProfileAction}
          searchClubs={findClubsAction}
          clubValidated={details.club ? details.club.validated : null}
          openPrivate={section === "discipline"}
          disciplines={disciplines.map(({ name, family }) => ({ name, family }))}
          initial={{
            pseudo: profile.pseudo,
            bibNumber: String(profile.bib.number),
            bibColor: profile.bib.color,
            sex: details.sex ?? "",
            disciplines: details.disciplines,
            club: details.club,
            newClubName: "",
            newClubCity: "",
            familyRanking: details.familyRanking,
          }}
        />
      </div>
    </main>
  );
}
