import { redirect } from "next/navigation";

import { getMyPersonalBests } from "@/application/personal-bests";
import { BackHeader } from "@/components/game/back-header";
import { PersonalBestList } from "@/components/personal-bests/personal-best-list";
import { ErrorNotice } from "@/components/error-notice";

import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { getCurrentUser } from "../../session";
import { myFinals } from "./session";

const text = messages.personalBests;

/** « Mes PB » (#1828): the signed-in player's PBs by family, private. */
export default async function PersonalBestsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/pb")}`);
  const mine = await readOr(
    "personal bests",
    getMyPersonalBests({ finals: await myFinals() }).execute(),
    null,
  );
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
        <BackHeader href="/profil" label={text.back} title={text.title} subtitle={text.intro} />
        {mine ? (
          <PersonalBestList groups={mine.groups} />
        ) : (
          <ErrorNotice
            retryHref="/profil/pb"
            message={messages.errors.PERSONAL_BESTS_UNAVAILABLE}
          />
        )}
      </div>
    </main>
  );
}
