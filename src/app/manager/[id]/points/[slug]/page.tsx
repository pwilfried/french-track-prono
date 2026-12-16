import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getMyManagerScore, type MyManagerScore } from "@/application/manager-scores";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronLeft, ChevronRight } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { JokerEffects } from "@/components/manager/manager-jokers";
import { PointsBreakdown } from "@/components/manager/points-breakdown";
import {
  createSupabaseManagerCatalogue,
  createSupabaseManagerLineups,
  createSupabaseManagerScoreRepository,
} from "@/infra";

import { messages } from "../../../../messages.fr";
import { getSessionClient } from "../../../../session";
import { managerPorts } from "../../../data";

const text = messages.managerPoints;

/**
 * « Mes points » (#431, #1036): the Manager score of the player for one competition of the league,
 * its three figures, every athlete who counted from the strongest to the weakest, then the bench.
 */
export default async function ManagerPointsPage({
  params,
}: {
  params: Promise<{ id: string; slug: string }>;
}) {
  const { id, slug } = await params;
  const path = `/manager/${id}/points/${slug}`;
  const ports = await managerPorts(path);
  const client = await getSessionClient();
  let mine: MyManagerScore | "error";
  try {
    mine = await getMyManagerScore({
      managerLeagues: ports.managerLeagues,
      catalogue: createSupabaseManagerCatalogue(client),
      lineups: createSupabaseManagerLineups(client),
      scores: createSupabaseManagerScoreRepository(client),
    }).execute({ leagueId: id, slug });
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "LEAGUE_NOT_FOUND" || error.code === "COMPETITION_NOT_FOUND") notFound();
    mine = "error";
  }

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-md flex-col gap-1 px-4 pt-3">
        <Link
          href={`/manager/${id}/alignement`}
          className="-ml-3 inline-flex min-h-11 items-center gap-1 self-start px-3 text-sm font-bold text-game-ink-soft"
        >
          <ChevronLeft className="size-4" />
          {messages.lineup.title}
        </Link>
        {mine !== "error" && <p className="break-words text-sm text-game-ink-soft">{mine.name}</p>}
        <h1 className={`${PAGE_TITLE} text-[42px]`}>{text.title}</h1>
      </header>
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-7 pt-3">
        {mine === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.MANAGER_SCORES_UNAVAILABLE} />
        ) : mine.score === null ? (
          <p role="status" className="rounded-[14px] bg-game-inset p-3.5 text-sm font-semibold">
            {text.notYet}
          </p>
        ) : (
          <>
            <PointsBreakdown mine={{ ...mine, score: mine.score }} />
            <JokerEffects effects={mine.score.jokerEffects ?? []} />
            <Link
              href={`/manager/${id}/alignement/${slug}`}
              className="inline-flex min-h-11 items-center gap-1 font-bold"
            >
              {text.lineupLink}
              <ChevronRight className="size-4" />
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
