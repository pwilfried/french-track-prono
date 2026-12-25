import { notFound, redirect } from "next/navigation";

import { getMyNationalTeam } from "@/application/national-team";
import { getNationalTeamRankingPage } from "@/application/national-team-ranking";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ErrorNotice } from "@/components/error-notice";
import { NationalTeamRankingView } from "@/components/national-team/national-team-ranking";
import { createSupabaseNationalTeamRepository } from "@/infra";

import { findCompetition } from "../../../../competition";
import { messages } from "../../../../messages.fr";
import { readOr } from "../../../../read-or";
import { paramText } from "../../../../search-params";
import { getCurrentUser, getSessionClient } from "../../../../session";

/**
 * The ranking of « Ma sélection » (#2344): every player, or a league of the reader (`?ligue=`), as
 * many lines as asked (`?voir=`).
 */
export default async function NationalTeamRankingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ligue?: string | string[]; voir?: string | string[] }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const game = `/competitions/${slug}/selection`;
  const path = `${game}/classement`;
  const [competition, user] = await Promise.all([findCompetition(slug), getCurrentUser()]);
  if (!competition) notFound();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(path)}`);

  const ports = { nationalTeams: createSupabaseNationalTeamRepository(await getSessionClient()) };
  const [mine, page] = await Promise.all([
    readOr(
      "my national team",
      getMyNationalTeam(ports).execute({ competitionSlug: slug, now: new Date() }),
      "error" as const,
    ),
    readOr(
      "national team ranking",
      getNationalTeamRankingPage(ports).execute({
        competitionSlug: slug,
        leagueId: paramText(query.ligue) ?? null,
        shown: Number(paramText(query.voir) ?? "0"),
      }),
      "error" as const,
    ),
  ]);
  if (mine === null) notFound();

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">
        <ChampionshipHeader
          back={{ href: game, label: messages.nationalTeam.title }}
          title={messages.championship.ranking}
          line={
            mine === "error" || mine.over || !mine.ranked
              ? competition.name
              : messages.championship.provisionalOf(competition.name)
          }
        />
        {page === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.RANKING_UNAVAILABLE} />
        ) : (
          <NationalTeamRankingView {...page} path={path} />
        )}
      </div>
    </main>
  );
}
