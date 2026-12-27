import { redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getChallengeSeason } from "@/application/frenchtrack";
import { BackHeader } from "@/components/game/back-header";
import { ErrorNotice } from "@/components/error-notice";
import { Bib } from "@/components/game/bib";
import { challengeSeasonOf } from "@/domain/frenchtrack";
import { createSupabaseFrenchTrackRepository } from "@/infra";
import { cn } from "@/lib/utils";

import { loadSeasonCutover } from "../../competition";
import { messages } from "../../messages.fr";
import { getCurrentUser, getSessionClient } from "../../session";

const text = messages.challenge;
const HERE = "/classement/frenchtrack";

/**
 * « Qui bat FrenchTrack le plus souvent ? » (#674): the players of the season's challenges, by
 * challenges won, then points on the challenges played; my place on top.
 */
export default async function FrenchTrackSeasonPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(HERE)}`);
  const year = challengeSeasonOf(new Date().toISOString(), await loadSeasonCutover());

  let season;
  try {
    season = await getChallengeSeason({
      frenchTrack: createSupabaseFrenchTrackRepository(await getSessionClient()),
    }).execute({ year, userId: user.userId });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    season = "error" as const;
  }

  return (
    <main id="main" className="game-surface flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        <BackHeader
          href="/classement"
          label={text.seasonBack}
          title={text.seasonTitle}
          subtitle={String(year)}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 py-4">
        <p className="text-sm text-game-ink-soft">{text.seasonIntro}</p>
        {season === "error" ? (
          <ErrorNotice retryHref={HERE} message={messages.errors.FRENCHTRACK_UNAVAILABLE} />
        ) : season.standings.length === 0 ? (
          <p className="rounded-card bg-game-card p-4 text-game-ink-soft ring-1 ring-game-line">
            {text.seasonEmpty}
          </p>
        ) : (
          <>
            <p
              data-my-challenge-place
              className="rounded-card bg-game-night p-4 font-bold text-white"
            >
              {season.mine
                ? `${text.myPlace(season.mine.rank)}, ${text.wins(season.mine.wins, season.mine.played)}`
                : text.notPlayed}
            </p>
            <ol className="flex flex-col gap-2">
              {season.standings.map((row) => {
                const me = row.userId === user.userId;
                return (
                  <li
                    key={row.userId}
                    className={cn(
                      "flex min-h-14 items-center gap-3 rounded-2xl bg-game-card px-3 py-2 ring-1 ring-game-line",
                      me && "ring-2 ring-game-gold-stroke",
                    )}
                  >
                    <span className="w-7 shrink-0 text-center font-game text-sm font-bold">
                      {row.rank}
                    </span>
                    <Bib number={String(row.outfit.number)} band={row.outfit.color} size="sm" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="break-words font-bold">{row.pseudo}</span>
                      <span className="text-xs text-game-ink-soft">
                        {text.wins(row.wins, row.played)}
                      </span>
                    </span>
                    <span className="shrink-0 font-game text-sm font-bold tabular-nums">
                      {text.points(row.points)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </div>
    </main>
  );
}
