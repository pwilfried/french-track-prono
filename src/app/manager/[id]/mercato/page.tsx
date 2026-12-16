import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getManagerLeague } from "@/application/manager-leagues";
import { getManagerMercatoReview, type ManagerMercatoReview } from "@/application/manager-reveal";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { BackHeader } from "@/components/game/back-header";
import { RoundSummary } from "@/components/manager/round-summary";
import { cn } from "@/lib/utils";
import { createSupabaseManagerCatalogue, createSupabaseManagerReveals } from "@/infra";

import { messages } from "../../../messages.fr";
import { getSessionClient } from "../../../session";
import { managerPorts } from "../../data";

const text = messages.mercatoReview;

/**
 * The mercato read again round by round (#1089): one round at a time (`?tour=N`, the first one by
 * default), every athlete bid on with every bid and who won. Only closed rounds are listed, row level
 * security keeps the bids of a round still open secret; the league links here once the mercato is over.
 */
export default async function MercatoReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tour?: string }>;
}) {
  const { id } = await params;
  const { tour } = await searchParams;
  const path = `/manager/${id}/mercato`;
  const ports = await managerPorts(tour ? `${path}?tour=${tour}` : path);
  const client = await getSessionClient();

  let review: ManagerMercatoReview | "error";
  let leagueName: string | null = null;
  try {
    const [found, league] = await Promise.all([
      getManagerMercatoReview({
        reveals: createSupabaseManagerReveals(client),
        catalogue: createSupabaseManagerCatalogue(client),
        managerLeagues: ports.managerLeagues,
      }).execute({ leagueId: id, round: Number(tour) || undefined, userId: ports.userId }),
      getManagerLeague(ports).execute({ id }),
    ]);
    review = found;
    leagueName = league.name;
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND") notFound();
    review = "error";
  }

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-md px-4 pt-3">
        {/* Back to the league the player comes from, by its name (#987). */}
        <BackHeader
          href={`/manager/${id}`}
          label={leagueName ?? messages.manager.back}
          title={text.title}
          subtitle={text.subtitle}
        />
      </div>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-4 pb-7">
        {review === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.MANAGER_BIDS_UNAVAILABLE} />
        ) : review.round === null ? (
          <>
            <p className="rounded-card bg-game-card p-4 text-sm text-game-ink-soft ring-1 ring-game-line">
              {text.empty}
            </p>
            <Link href={`/manager/${id}/equipe`} className={GAME_OUTLINE_BUTTON}>
              {text.toTeam}
            </Link>
          </>
        ) : (
          <>
            <nav
              aria-label={text.rounds}
              className="grid gap-1 rounded-xl bg-game-track p-1"
              style={{ gridTemplateColumns: `repeat(${review.rounds.length}, minmax(0, 1fr))` }}
            >
              {review.rounds.map((round) => (
                <Link
                  key={round}
                  href={`${path}?tour=${round}`}
                  aria-current={round === review.round ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 min-w-0 items-center justify-center truncate rounded-[9px] px-1 text-sm focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none",
                    round === review.round
                      ? "bg-game-tab font-extrabold text-game-tab-ink shadow-sm"
                      : "font-bold text-game-track-ink",
                  )}
                >
                  {messages.roundReveal.roundLink(round)}
                </Link>
              ))}
            </nav>
            <RoundSummary round={review.round} athletes={review.athletes} hideTitle />
            <Link href={`/manager/${id}/equipe`} className={GAME_OUTLINE_BUTTON}>
              {text.toTeam}
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
