import { notFound, redirect } from "next/navigation";

import {
  getMyPentathlon,
  getPentathlonPodium,
  searchPentathlonAthletes,
} from "@/application/pentathlon";
import { ErrorNotice } from "@/components/error-notice";
import { PentathlonFollow } from "@/components/pentathlon/pentathlon-follow";
import { ChampionshipHeader } from "@/components/championship/championship-header";
import { ChampionshipPage } from "@/components/championship/championship-page";
import { PentathlonPlay } from "@/components/pentathlon/pentathlon-play";
import { pentathlonPoints } from "@/components/pentathlon/points";
import { daysBetween } from "@/domain/competition";
import { pentathlonTotal } from "@/domain/pentathlon";
import { createSupabasePentathlonRepository } from "@/infra";

import { currentCompetitionDay, findCompetition } from "../../../competition";
import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { getCurrentUser, getSessionClient } from "../../../session";
import { answerPentathlonAction, searchPentathlonAthletesAction } from "./actions";
import { PlayFieldset, SuspensionBanner } from "@/components/sanctions/suspension";
import { withSuspension } from "../../../suspension";

const text = messages.pentathlon;

/**
 * The championship pentathlon (#1833): the player's five answers, until the first event starts;
 * then where they stand, and the ranking (#2341).
 */
async function PentathlonPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const path = `/competitions/${slug}/pentathlon`;
  const [competition, user] = await Promise.all([findCompetition(slug), getCurrentUser()]);
  if (!competition) notFound();
  if (!user) redirect(`/connexion?next=${encodeURIComponent(path)}`);

  const now = new Date();
  const ports = { pentathlons: createSupabasePentathlonRepository(await getSessionClient()) };
  const mine = await readOr(
    "my pentathlon",
    getMyPentathlon(ports).execute({ competitionSlug: slug, now }),
    "error" as const,
  );
  if (mine === null) notFound();
  const asksAthlete =
    mine !== "error" && !mine.locked && mine.questions.some((q) => q.answerType === "athlete");
  const athletes = asksAthlete
    ? await readOr(
        "pentathlon athletes",
        searchPentathlonAthletes(ports).execute({ competitionSlug: slug, query: "" }),
        [],
      )
    : [];

  const ranking =
    mine !== "error" && mine.locked
      ? await readOr(
          "pentathlon podium",
          getPentathlonPodium(ports).execute({ competitionSlug: slug }),
          null,
        )
      : null;
  const today = currentCompetitionDay();
  const championshipDay =
    competition.startsOn <= today && today <= competition.endsOn
      ? daysBetween(competition.startsOn, today) + 1
      : null;

  return (
    <ChampionshipPage>
      <ChampionshipHeader
        back={{ href: `/competitions/${slug}`, label: competition.name }}
        title={text.title}
        line={
          mine === "error"
            ? undefined
            : mine.rankedAt
              ? text.follow.over(mine.rankedAt)
              : mine.locked
                ? text.follow.locked(
                    championshipDay,
                    mine.questions.some((q) => q.answer !== null),
                  )
                : text.intro(
                    messages.competition.dates(competition.startsOn, competition.endsOn),
                    pentathlonPoints(pentathlonTotal(mine.questions)),
                  )
        }
      />
      <SuspensionBanner />
      {mine === "error" ? (
        <ErrorNotice retryHref={path} message={messages.errors.PENTATHLON_UNREADABLE} />
      ) : mine.locked ? (
        <PentathlonFollow
          questions={mine.questions}
          people={mine.people}
          final={mine.rankedAt !== null}
          ranking={ranking}
          path={path}
          competition={competition.name}
        />
      ) : (
        <PlayFieldset>
          {" "}
          <PentathlonPlay
            questions={mine.questions}
            athletes={athletes}
            when={messages.competitionPage.when(mine.lockAt, now)}
            path={path}
            competition={competition.name}
            save={answerPentathlonAction.bind(null, slug)}
            search={searchPentathlonAthletesAction.bind(null, slug)}
          />
        </PlayFieldset>
      )}
    </ChampionshipPage>
  );
}

export default withSuspension(PentathlonPage);
