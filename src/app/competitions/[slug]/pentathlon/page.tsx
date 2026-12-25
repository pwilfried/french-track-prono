import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { getMyPentathlon, searchPentathlonAthletes } from "@/application/pentathlon";
import { ErrorNotice } from "@/components/error-notice";
import { ChevronLeft } from "@/components/game/icons";
import { PentathlonPlay } from "@/components/pentathlon/pentathlon-play";
import { pentathlonPoints } from "@/components/pentathlon/points";
import { pentathlonTotal } from "@/domain/pentathlon";
import { createSupabasePentathlonRepository } from "@/infra";

import { findCompetition } from "../../../competition";
import { messages } from "../../../messages.fr";
import { readOr } from "../../../read-or";
import { getCurrentUser, getSessionClient } from "../../../session";
import { answerPentathlonAction, searchPentathlonAthletesAction } from "./actions";

const text = messages.pentathlon;

/** The championship pentathlon (#1833): the player's five answers, until the first event starts. */
export default async function PentathlonPage({ params }: { params: Promise<{ slug: string }> }) {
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

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3">
        <header className="flex flex-col gap-1.5">
          <Link
            href={`/competitions/${slug}`}
            className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start text-sm font-bold text-game-ink-soft"
          >
            <ChevronLeft className="size-[18px] shrink-0" strokeWidth={2.4} />
            {competition.name}
          </Link>
          <h1 className="font-game text-[38px] leading-[0.94] font-black break-words uppercase">
            {text.title}
          </h1>
          {mine !== "error" && (
            <p className="text-sm text-game-ink-soft">
              {text.intro(
                messages.competition.dates(competition.startsOn, competition.endsOn),
                pentathlonPoints(pentathlonTotal(mine.questions)),
              )}
            </p>
          )}
        </header>
        {mine === "error" ? (
          <ErrorNotice retryHref={path} message={messages.errors.PENTATHLON_UNREADABLE} />
        ) : (
          <PentathlonPlay
            questions={mine.questions}
            athletes={athletes}
            locked={mine.locked}
            when={messages.competitionPage.when(mine.lockAt, now)}
            path={path}
            competition={competition.name}
            save={answerPentathlonAction.bind(null, slug)}
            search={searchPentathlonAthletesAction.bind(null, slug)}
          />
        )}
      </div>
    </main>
  );
}
