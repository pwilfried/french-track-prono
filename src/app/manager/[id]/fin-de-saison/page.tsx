import Link from "next/link";
import { notFound } from "next/navigation";
import { SECTION_TITLE } from "@/components/game/section-title";
import { playerName } from "@/components/manager/player-name";
import { Cup } from "@/components/game/icons";
import { Singlet } from "@/components/game/singlet";
import { Podium } from "@/components/game/podium";

import { UseCaseError } from "@/application/errors";
import { getManagerSeasonEnd, type ManagerSeasonEndView } from "@/application/manager-honours";
import { ErrorNotice } from "@/components/error-notice";
import { LeagueHero } from "@/components/leagues/league-hero";
import { TIME_ZONE } from "@/domain/competition";
import { createSupabaseManagerHonoursRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { managerPorts } from "../../data";
import { StandingsTable } from "../../standings-table";

const text = messages.managerSeasonEnd;

const yearOf = (iso: string) =>
  Number(
    new Intl.DateTimeFormat("fr-FR", { year: "numeric", timeZone: TIME_ZONE }).format(
      new Date(iso),
    ),
  );

/**
 * « Fin de saison » (#434, board 10): the champion or the player's final place, the frozen final
 * standings (champion in gold), then « Ma saison »: Manager points, W, D, L, best athlete and
 * the record against the main rival.
 */
export default async function ManagerSeasonEndPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const path = `/manager/${id}/fin-de-saison`;
  const ports = await managerPorts(path);
  let view: ManagerSeasonEndView | "error";
  try {
    view = await getManagerSeasonEnd({
      ...ports,
      honours: createSupabaseManagerHonoursRepository(await getSessionClient()),
    }).execute({ leagueId: id });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    view = "error";
  }

  return (
    <main id="main" className="flex flex-1 flex-col">
      <LeagueHero
        title={text.title}
        subtitle={view === "error" ? text.title : view.leagueName}
        back={{
          href: `/manager/${id}`,
          label: view === "error" ? messages.manager.back : view.leagueName,
        }}
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 py-6">
        {view === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.MANAGER_HONOURS_UNAVAILABLE} />
        ) : !view.ended ? (
          <p role="status" className="rounded-card bg-muted p-4 text-sm font-semibold">
            {text.notOver}
          </p>
        ) : (
          <>
            <section
              aria-labelledby="verdict"
              className="flex flex-col items-center gap-2 text-center"
            >
              <Cup
                role="img"
                aria-hidden={undefined}
                aria-label={text.cupLabel}
                strokeWidth={1.6}
                className="size-20 text-game-gold-stroke"
              />
              <h2 id="verdict" className="font-game text-5xl leading-none font-black uppercase">
                {view.review
                  ? view.review.champion
                    ? text.champion
                    : text.place(view.review.rank, view.review.players)
                  : text.championOf(playerName(view.champion ?? { pseudo: null }))}
              </h2>
              <p className="text-muted-foreground">
                {text.season(view.leagueName, yearOf(view.endedAt!))}
              </p>
              {view.titleChange && (
                <p className="text-sm font-semibold break-words">
                  {text.titleChange(
                    view.titleChange.mine,
                    playerName(view.champion ?? { pseudo: null }),
                    view.titleChange.former && playerName(view.titleChange.former),
                  )}
                </p>
              )}
              {view.review && (
                <p className="text-sm">
                  {text.summary(
                    view.review.champion,
                    view.review.wins,
                    view.review.wins + view.review.draws + view.review.losses,
                  )}
                </p>
              )}
            </section>

            <Podium
              steps={view.rows.slice(0, 3).map((r) => ({
                key: r.userId,
                rank: r.rank,
                name: playerName(r.participant),
                score: text.podiumScore(r.points),
                mine: r.mine,
              }))}
            />

            <section aria-labelledby="final" className="flex flex-col gap-2">
              <h2 id="final" className={SECTION_TITLE}>
                {text.standingsTitle}
              </h2>
              <StandingsTable rows={view.rows} caption={text.standingsCaption} />
            </section>

            {view.review && (
              <section aria-labelledby="my-season" className="flex flex-col gap-2">
                <h2 id="my-season" className={SECTION_TITLE}>
                  {text.mySeason}
                </h2>
                <ul className="grid grid-cols-3 gap-2">
                  {[
                    [view.review.wins, text.winsLabel(view.review.wins), "text-game-win-text"],
                    [view.review.draws, text.drawsLabel(view.review.draws), ""],
                    [view.review.losses, text.lossesLabel(view.review.losses), ""],
                  ].map(([n, label, ink]) => (
                    <li
                      key={label}
                      className="flex flex-col items-center rounded-xl bg-card px-2 py-2.5 text-center"
                    >
                      <span
                        className={`font-game text-4xl leading-none font-black tabular-nums ${ink}`}
                      >
                        {n}
                      </span>
                      <span className="text-[13px] text-muted-foreground">{label}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex min-h-16 items-center gap-3 rounded-card bg-card px-4 py-2">
                  {view.review.bestAthlete && (
                    <Singlet country={view.review.bestAthlete.country ?? null} size={44} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">{text.bestAthlete}</p>
                    <p className="font-game text-lg leading-tight font-black break-words">
                      {view.review.bestAthlete
                        ? text.bestAthleteValue(
                            view.review.bestAthlete.name,
                            view.review.bestAthlete.points,
                          )
                        : text.noBestAthlete}
                    </p>
                  </div>
                </div>
                <dl className="flex flex-col divide-y divide-border rounded-card border border-border bg-card">
                  {[
                    [text.managerPoints, `${view.review.managerPoints}`],
                    ...(view.review.rival
                      ? [
                          [
                            text.rival(playerName(view.review.rival.participant)),
                            text.rivalValue(
                              view.review.rival.wins,
                              view.review.rival.draws,
                              view.review.rival.losses,
                            ),
                          ],
                        ]
                      : []),
                  ].map(([term, value]) => (
                    <div
                      key={term}
                      className="flex min-h-12 items-center justify-between gap-3 px-4 py-2"
                    >
                      <dt className="min-w-0 break-words text-sm text-muted-foreground">{term}</dt>
                      <dd className="text-right font-game text-base font-black break-words">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            <p className="rounded-card bg-muted p-4 text-sm">{text.nextSeason}</p>
            <Link
              href="/profil?vue=vitrine"
              className="inline-flex min-h-11 items-center font-semibold text-game-gold-text underline underline-offset-4"
            >
              {text.honoursTitle}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
