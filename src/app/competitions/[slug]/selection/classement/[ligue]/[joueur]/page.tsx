import { notFound, redirect } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getNationalTeamMate } from "@/application/national-team-ranking";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ErrorNotice } from "@/components/error-notice";
import { Bib } from "@/components/game/bib";
import { NationalTeamMate } from "@/components/national-team/national-team-mate";
import { createSupabaseNationalTeamRepository } from "@/infra";

import { findCompetition } from "../../../../../../competition";
import { messages } from "../../../../../../messages.fr";
import { logReadFailure } from "../../../../../../read-or";
import { getCurrentUser, getSessionClient } from "../../../../../../session";

/**
 * The team of a league mate (#2344), from the ranking of the league. The database checks that the
 * reader is in it; a team they may not read does not exist for them.
 */
export default async function NationalTeamMatePage({
  params,
}: {
  params: Promise<{ slug: string; ligue: string; joueur: string }>;
}) {
  const { slug, ligue: leagueId, joueur: playerId } = await params;
  const game = `/competitions/${slug}/selection`;
  const ranking = `${game}/classement?ligue=${encodeURIComponent(leagueId)}`;
  const path = `${game}/classement/${leagueId}/${playerId}`;
  const [competition, user] = await Promise.all([findCompetition(slug), getCurrentUser()]);
  if (!competition) notFound();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(path)}`);
  if (playerId === user.userId) redirect(game);

  const nationalTeams = createSupabaseNationalTeamRepository(await getSessionClient());
  const mate = await getNationalTeamMate({ nationalTeams })
    .execute({ competitionSlug: slug, leagueId, playerId })
    .catch((error: unknown) => {
      if (!(error instanceof UseCaseError)) throw error;
      if (error.code === "NOT_LEAGUE_MEMBER") return null;
      logReadFailure("national team of a league mate", error);
      return "error" as const;
    });
  if (mate === null) notFound();

  const back = { href: ranking, label: messages.championship.ranking };
  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">
        {mate === "error" ? (
          <>
            <ChampionshipHeader back={back} title={messages.nationalTeam.title} />
            <ErrorNotice retryHref={path} message={messages.nationalTeam.mate.unreadable} />
          </>
        ) : (
          <>
            <ChampionshipHeader
              back={back}
              title={mate.pseudo}
              bib={<Bib number={String(mate.bib.number)} band={mate.bib.color} size="lg" />}
            />
            <NationalTeamMate {...mate} />
          </>
        )}
      </div>
    </main>
  );
}
