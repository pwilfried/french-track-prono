import { notFound, redirect } from "next/navigation";

import { getMyNationalTeam, inFinals, listPickableAthletes } from "@/application/national-team";
import { getNationalTeamPodium } from "@/application/national-team-ranking";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ErrorNotice } from "@/components/error-notice";
import {
  announcementDay,
  GreatAbsent,
  NationalTeamAnnounced,
} from "@/components/national-team/national-team-announced";
import { NationalTeamLocked } from "@/components/national-team/national-team-locked";
import {
  NationalTeamRankingSection,
  NationalTeamSummary,
} from "@/components/national-team/national-team-summary";
import { NationalTeamPlay } from "@/components/national-team/national-team-play";
import { createSupabaseNationalTeamRepository } from "@/infra";

import { findCompetition } from "../../../competition";
import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { getCurrentUser, getSessionClient } from "../../../session";
import { setNationalTeamPickAction } from "./actions";

const text = messages.nationalTeam;

/**
 * « Ma sélection » (#2098): the player picks their French team, reads it once locked, then sees who
 * goes (#2343) and, at the championship, what their team gives (#2344).
 */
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
  const summary = team !== "error" && inFinals(team);
  // The first players: in the summary, or for who did not play.
  const podium =
    team !== "error" && team.ranked && (summary || team.picks.length === 0)
      ? await readOr(
          "national team podium",
          getNationalTeamPodium(ports).execute({ competitionSlug: slug }),
          null,
        )
      : undefined;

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
        {team !== "error" && team.picks.length > 0 && summary ? (
          <>
            {header(text.summary.intro(competition.name, team.over))}
            <NationalTeamSummary
              team={team}
              podium={podium ?? null}
              path={path}
              competition={competition.name}
            />
          </>
        ) : team !== "error" && team.announcement ? (
          <>
            {header(text.announcement.intro(announcementDay(team.announcement.announcedOn)))}
            {team.picks.length > 0 ? (
              <NationalTeamAnnounced
                team={team}
                announcement={team.announcement}
                path={path}
                competition={competition.name}
              />
            ) : (
              <>
                <NationalTeamLocked team={team} back={competitionPath} />
                {team.announcement.greatAbsent && (
                  <GreatAbsent athlete={team.announcement.greatAbsent} mine={false} />
                )}
                <NationalTeamRankingSection
                  ranking={podium ? podium.ranking : null}
                  over={team.over}
                  path={path}
                />
              </>
            )}
          </>
        ) : team !== "error" && team.locked ? (
          <>
            {header(text.lockedIntro(competition.name))}
            <NationalTeamLocked team={team} back={competitionPath} />
            {podium !== undefined && (
              <NationalTeamRankingSection
                ranking={podium && podium.ranking}
                over={team.over}
                path={path}
              />
            )}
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
