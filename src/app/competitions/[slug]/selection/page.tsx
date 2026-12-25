import { notFound, redirect } from "next/navigation";

import { getMyNationalTeam, listPickableAthletes } from "@/application/national-team";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ErrorNotice } from "@/components/error-notice";
import { NationalTeamLocked } from "@/components/national-team/national-team-locked";
import { NationalTeamPlay } from "@/components/national-team/national-team-play";
import { createSupabaseNationalTeamRepository } from "@/infra";

import { findCompetition } from "../../../competition";
import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { getCurrentUser, getSessionClient } from "../../../session";
import { setNationalTeamPickAction } from "./actions";

const text = messages.nationalTeam;

/** « Ma sélection » (#2098): the player picks their French team, then reads it once locked. */
export default async function NationalTeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const competitionPath = `/competitions/${slug}`;
  const path = `${competitionPath}/selection`;
  const [competition, user] = await Promise.all([findCompetition(slug), getCurrentUser()]);
  if (!competition) notFound();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(path)}`);

  const now = new Date();
  const ports = { nationalTeams: createSupabaseNationalTeamRepository(await getSessionClient()) };
  const [team, athletes] = await Promise.all([
    readOr(
      "my national team",
      getMyNationalTeam(ports).execute({ competitionSlug: slug, now }),
      "error" as const,
    ),
    readOr(
      "national team athletes",
      listPickableAthletes(ports).execute({ competitionSlug: slug }),
      "error" as const,
    ),
  ]);
  if (team === null) notFound();

  const header = (line?: string) => (
    <ChampionshipHeader
      back={{ href: competitionPath, label: competition.name }}
      title={text.title}
      line={line}
    />
  );
  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">
        {team !== "error" && team.locked ? (
          <>
            {header(text.lockedIntro(competition.name))}
            <NationalTeamLocked team={team} back={competitionPath} />
          </>
        ) : team === "error" || athletes === "error" ? (
          <>
            {header()}
            <ErrorNotice retryHref={path} message={messages.errors.NATIONAL_TEAM_UNREADABLE} />
          </>
        ) : (
          <>
            {header(
              text.intro(
                competition.name,
                team.teamSize,
                messages.competitionPage.when(team.lockAt, now),
              ),
            )}
            <NationalTeamPlay
              team={team}
              athletes={athletes}
              path={path}
              competition={competition.name}
              save={setNationalTeamPickAction.bind(null, slug)}
            />
          </>
        )}
      </div>
    </main>
  );
}
