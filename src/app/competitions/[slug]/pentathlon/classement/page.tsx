import { notFound, redirect } from "next/navigation";

import { getMyPentathlon, getPentathlonRankingPage } from "@/application/pentathlon";
import { RANKING_PAGE_SIZE } from "@/application/ranking-page";
import { ErrorNotice } from "@/components/error-notice";
import { RankingPages } from "@/components/leaderboard/ranking-pages";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ChampionshipRankingList } from "@/components/championship/championship-ranking";
import { createSupabasePentathlonRepository } from "@/infra";

import { findCompetition } from "../../../../competition";
import { messages } from "../../../../messages.fr";
import { readOr } from "../../../../read-or";
import { paramText } from "../../../../search-params";
import { getCurrentUser, getSessionClient } from "../../../../session";

const text = messages.pentathlon;

/** Every player of the championship pentathlon (#2341), a page at a time (?page=). */
export default async function PentathlonRankingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const pentathlon = `/competitions/${slug}/pentathlon`;
  const path = `${pentathlon}/classement`;
  const [competition, user] = await Promise.all([findCompetition(slug), getCurrentUser()]);
  if (!competition) notFound();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(path)}`);

  const ports = { pentathlons: createSupabasePentathlonRepository(await getSessionClient()) };
  const [mine, ranking] = await Promise.all([
    readOr(
      "my pentathlon",
      getMyPentathlon(ports).execute({ competitionSlug: slug, now: new Date() }),
      "error" as const,
    ),
    readOr(
      "pentathlon ranking",
      getPentathlonRankingPage(ports).execute({
        competitionSlug: slug,
        page: Number(paramText(query.page) ?? "1"),
      }),
      "error" as const,
    ),
  ]);
  if (mine === null) notFound();

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">
        <ChampionshipHeader
          back={{ href: pentathlon, label: text.title }}
          title={messages.championship.ranking}
          line={
            mine === "error" || mine.rankedAt
              ? competition.name
              : messages.championship.provisionalOf(competition.name)
          }
        />
        {ranking === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.RANKING_UNAVAILABLE} />
        ) : ranking.players === 0 ? (
          <p className="rounded-2xl bg-game-card p-4 ring-1 ring-game-edge">{text.ranking.empty}</p>
        ) : (
          <>
            <ChampionshipRankingList lines={ranking.lines} label={text.ranking.label} />
            {ranking.pages > 1 && (
              <RankingPages
                page={ranking.page}
                pages={ranking.pages}
                players={ranking.players}
                size={RANKING_PAGE_SIZE}
                hrefOf={(page) => `${path}?page=${page}`}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}
