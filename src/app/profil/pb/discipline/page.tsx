import { redirect } from "next/navigation";

import { getPersonalBestDetail } from "@/application/personal-bests";
import { Animal } from "@/components/band/animal";
import { BackHeader } from "@/components/game/back-header";
import { ErrorNotice } from "@/components/error-notice";
import { pbHref, pbPath } from "@/components/personal-bests/format";
import { FINALS_PAGE, PersonalBestDetail } from "@/components/personal-bests/personal-best-detail";
import { animalOrHare } from "@/domain/band";
import { seasonName } from "@/domain/season";

import { currentCompetitionDay, loadSeasonCutover } from "../../../competition";
import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { paramText } from "../../../search-params";
import { getCurrentUser } from "../../../session";
import { myFinals } from "../session";

const text = messages.personalBests;
/** « Voir plus » adds a page of finals; the number asked is bounded (« Penser joueur », rule 3). */
const MAX_SHOWN = 500;

/** The page of one discipline in « Mes PB » (#1828): PB, SB, the latest finals. */
export default async function PersonalBestDetailPage({
  searchParams,
}: {
  searchParams: Promise<{ nom?: string | string[]; plus?: string | string[] }>;
}) {
  const query = await searchParams;
  const discipline = (paramText(query.nom) ?? "").slice(0, 100);
  const href = pbPath(discipline);
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(href)}`);
  const asked = Number(paramText(query.plus));
  const shown = Math.min(
    MAX_SHOWN,
    Number.isInteger(asked) && asked > FINALS_PAGE ? asked : FINALS_PAGE,
  );
  const detail = await readOr(
    "personal best detail",
    getPersonalBestDetail({ finals: await myFinals() }).execute({
      discipline,
      today: currentCompetitionDay(),
      cutover: await loadSeasonCutover(),
    }),
    "error" as const,
  );
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6">
        <BackHeader href="/profil/pb" label={text.detailBack} title={discipline} />
        {detail === "error" ? (
          <ErrorNotice retryHref={href} message={messages.errors.PERSONAL_BESTS_UNAVAILABLE} />
        ) : detail === null ? (
          <p className="rounded-card bg-game-card p-4 text-sm ring-1 ring-game-line">
            {text.unknown}
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <Animal
                kind={animalOrHare(detail.family)}
                className="size-14 rounded-full bg-game-cream"
              />
              <p className="text-game-ink-soft">{text.played(detail.played)}</p>
            </div>
            <PersonalBestDetail
              pb={detail.pb}
              sb={detail.sb}
              season={seasonName(detail.season)}
              finals={detail.finals}
              shown={shown}
              moreHref={pbHref(discipline, shown + FINALS_PAGE)}
            />
          </>
        )}
      </div>
    </main>
  );
}
