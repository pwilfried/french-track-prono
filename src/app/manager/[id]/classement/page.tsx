import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getManagerStandings, type ManagerStandingsView } from "@/application/manager-championship";
import { ErrorNotice } from "@/components/error-notice";
import { LeagueHero } from "@/components/leagues/league-hero";
import { SECTION_TITLE } from "@/components/game/section-title";
import { cn } from "@/lib/utils";
import { playerName } from "@/components/manager/player-name";
import { createSupabaseManagerSeasonRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { managerPorts } from "../../data";
import { StandingsTable } from "../../standings-table";

const text = messages.managerChampionship;

/**
 * « Classement » (#433): the standings of the championship (rank, player, W, D, L, difference,
 * points), the player's line highlighted, the tie rule, then the player's next head-to-head.
 * Once the season is over, a link to its end (#434).
 */
export default async function ManagerStandingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const path = `/manager/${id}/classement`;
  const ports = await managerPorts(path);
  let view: ManagerStandingsView | "error";
  try {
    view = await getManagerStandings({
      ...ports,
      season: createSupabaseManagerSeasonRepository(await getSessionClient()),
    }).execute({ leagueId: id });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    view = "error";
  }

  return (
    <main id="main" className="flex flex-1 flex-col">
      <LeagueHero
        title={text.standingsTitle}
        subtitle={view === "error" ? text.standingsCaption : view.leagueName}
        back={{
          href: `/manager/${id}`,
          label: view === "error" ? messages.manager.back : view.leagueName,
        }}
      />
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-6">
        {view === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.MANAGER_SEASON_UNAVAILABLE} />
        ) : (
          <>
            {view.ended && (
              <div
                role="status"
                className="flex flex-col gap-1 rounded-card game-night-tokens bg-game-night p-4 text-sm font-semibold text-white ring-1 ring-white/10"
              >
                <p>{text.ended}</p>
                <Link
                  href={`/manager/${id}/fin-de-saison`}
                  className="inline-flex min-h-11 items-center font-bold text-game-gold underline underline-offset-4"
                >
                  {text.endLink}
                </Link>
              </div>
            )}
            {!view.started && (
              <p role="status" className="rounded-card bg-muted p-4 text-sm font-semibold">
                {text.notStarted}
              </p>
            )}
            <StandingsTable rows={view.rows} caption={text.standingsCaption} difference />
            <p className="text-xs text-muted-foreground">{text.tieRule}</p>

            {view.started && (
              <section aria-labelledby="next" className="flex flex-col gap-2">
                <h2 id="next" className={SECTION_TITLE}>
                  {view.next ? text.nextTitle : text.noNext}
                </h2>
                {view.next && (
                  <>
                    <p className="text-sm text-muted-foreground">
                      {text.nextRound(view.next.round, view.next.competitionName)}
                    </p>
                    <ul className="flex flex-col rounded-card bg-card text-sm">
                      {view.next.duels.map((d, i) => (
                        <li
                          key={d.home.userId}
                          aria-current={d.mine ? "true" : undefined}
                          className={cn(
                            "grid min-h-[52px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-1.5",
                            i > 0 && "border-t border-border",
                            d.mine ? "font-extrabold" : "font-medium",
                          )}
                        >
                          <span className="break-words">{playerName(d.home)}</span>
                          <span className="text-center font-game text-[15px] text-muted-foreground">
                            {text.versus}
                          </span>
                          <span className="text-right break-words">{playerName(d.away)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <Link
                  href={`/manager/${id}/journee`}
                  className="inline-flex min-h-11 items-center font-semibold text-game-gold-text underline underline-offset-4"
                >
                  {text.calendarLink}
                </Link>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
