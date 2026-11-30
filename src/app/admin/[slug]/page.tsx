import Link from "next/link";
import { notFound } from "next/navigation";

import type { ScoreLine } from "@/application/compute-event-points";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { nextResultToEnter, type BacklogEvent } from "@/application/result-backlog";
import { ErrorNotice } from "@/components/error-notice";
import { PodiumMedals } from "@/components/podium/podium-medals";
import { buttonVariants } from "@/components/ui/button";
import { TIME_ZONE } from "@/domain/competition";
import { eventPhase } from "@/domain/countdown";
import type { EventDetail } from "@/domain/event";
import { missingPodiumRanks } from "@/domain/official-result";
import {
  createPublicSupabaseClient,
  createSupabaseEventReader,
  createSupabasePointsRepository,
  createSupabaseProfileRepository,
  createSupabaseResultBacklog,
} from "@/infra";

import { currentCompetition } from "../../competition";
import { messages } from "../../messages.fr";
import { ActionNotice, AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { ComputeForm } from "./compute-form";
import { EventEdit } from "./event-edit";
import { LockWarning } from "./lock-warning";
import { PromoteForm } from "./promote-form";
import { ScoreTable, type Scored } from "./score-table";

type Loaded = {
  event: EventDetail;
  /** The stored points of the event, best first. */
  scores: Scored[];
};

async function load(
  slug: string,
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
): Promise<Loaded | "error"> {
  try {
    const event = await getEvent({
      events: createSupabaseEventReader(createPublicSupabaseClient()),
    }).execute({ competitionSlug: null, eventSlug: slug });
    const lines = await createSupabasePointsRepository(client).findEventScores(event.id);
    // One profile read per player: fine for the size of a league of friends.
    const profiles = createSupabaseProfileRepository(client);
    const withPseudo = async (rows: ScoreLine[]) =>
      (
        await Promise.all(
          rows.map(async (line) => ({
            ...line,
            pseudo: (await profiles.find(line.userId))?.pseudo ?? "?",
          })),
        )
      ).sort((a, b) => b.points - a.points);
    return { event, scores: await withPseudo(lines) };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      return "error";
    }
    throw error;
  }
}

/** The next event to enter, null when all is entered; undefined when it cannot be read. */
async function nextEvent(event: EventDetail): Promise<BacklogEvent | null | undefined> {
  try {
    return await nextResultToEnter({
      backlog: createSupabaseResultBacklog(createPublicSupabaseClient()),
    }).execute({ now: new Date(), saved: event });
  } catch (error) {
    if (error instanceof UseCaseError) return undefined;
    throw error;
  }
}

/** « Épreuve suivante à saisir › » after a saved sheet, or « Tout est saisi 🎉 » (#1208). */
function NextToEnter({ next }: { next: BacklogEvent | null }) {
  return next ? (
    <Link href={`/admin/${next.slug}`} className={`${buttonVariants()} w-full`}>
      <span className="min-w-0 truncate">
        {messages.admin.next}
        <span className="sr-only"> {messages.events.name(next.discipline, next.gender)}</span>
      </span>
    </Link>
  ) : (
    <p className="rounded-card bg-muted p-4 text-sm font-semibold">{messages.admin.allDone}</p>
  );
}

export default async function AdminEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ enregistre?: string; erreur?: string }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const search = await searchParams;
  const notice =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  const loaded = await load(slug, client);

  if (loaded === "error") {
    return (
      <AdminShell title={messages.admin.title} section="results">
        <ErrorNotice retryHref={`/admin/${slug}`} message={messages.errors.RESULTS_UNAVAILABLE} />
      </AdminShell>
    );
  }

  const { event, scores } = loaded;
  // Times in the event's own competition.
  const competition = await currentCompetition(event.competitionSlug);
  const locked = eventPhase(new Date(), event.lockAt) === "locked";
  const hasResult = event.results.length > 0;
  const scored = scores.length > 0;
  const missing = missingPodiumRanks(event.results);
  // #1208: once a sheet is saved, on to the next event to enter.
  const next = search.enregistre && hasResult ? await nextEvent(event) : undefined;
  const when = new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIME_ZONE,
  }).format(new Date(event.startsAt));

  return (
    <AdminShell
      title={messages.events.name(event.discipline, event.gender)}
      back={{
        href: event.competitionSlug ? `/admin/competitions/${event.competitionSlug}` : "/admin",
        label: competition.name,
      }}
      section="results"
    >
      <header className="-mt-3">
        <div>
          {event.round !== "final" && (
            <p className="mt-1 text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {messages.rounds.name[event.round]}
            </p>
          )}
          <p className="mt-2 text-sm text-muted-foreground first-letter:uppercase">
            {when.replace(" à ", " · ")}
          </p>
          <Link
            href={`/admin/${slug}/depart`}
            className="mt-2 inline-flex min-h-11 items-center rounded-full bg-brand-soft px-4 text-sm font-bold text-brand-ink"
          >
            {messages.startList.link(event.entries.length)}
          </Link>
          <Link
            href={`/admin/${slug}/cotes`}
            className="ml-2 mt-2 inline-flex min-h-11 items-center rounded-full bg-gold-soft px-4 text-sm font-bold text-gold-ink"
          >
            {messages.odds.link}
          </Link>
          <Link
            href={`/admin/${slug}/performances`}
            className="ml-2 mt-2 inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-bold"
          >
            {messages.performances.link}
          </Link>
          <Link
            href={`/admin/${slug}/frenchtrack`}
            className="ml-2 mt-2 inline-flex min-h-11 items-center rounded-full bg-nuit px-4 text-sm font-bold text-white"
          >
            {messages.challenge.admin.link}
          </Link>
          {event.previousRounds.length > 0 && (
            <nav aria-label={messages.rounds.previousLinks} className="mt-2 flex flex-wrap gap-2">
              {event.previousRounds.map((round, index) => (
                <Link
                  key={round.slug}
                  href={`/admin/${round.slug}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold"
                >
                  {messages.rounds.label(round.round, index + 1)}
                </Link>
              ))}
            </nav>
          )}
          <div className="mt-3 flex flex-col gap-3">
            <ActionNotice saved={!!search.enregistre} error={notice} />
            {next !== undefined && <NextToEnter next={next} />}
            <EventEdit event={event} locked={locked} hasResult={hasResult} />
          </div>
          {hasResult && (
            <div className="mt-4 rounded-card border border-border bg-card p-4">
              <PodiumMedals results={event.results} />
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-4 pb-6">
        {!hasResult ? (
          <div className="flex flex-col gap-3">
            <p className="rounded-card bg-muted p-4 text-sm">{messages.admin.noSheet}</p>
            {/* #1063: saving a result before the lock locks the event at once. */}
            {!locked && <LockWarning />}
            <Link href={`/admin/${slug}/performances`} className={`${buttonVariants()} w-full`}>
              {messages.admin.enterSheet}
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <p
              role="status"
              className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
            >
              {scored ? messages.admin.computed(scores.length) : messages.admin.resultSaved}
            </p>
            {scored ? (
              <ScoreTable lines={scores} title={messages.admin.detail} />
            ) : missing.length > 0 ? (
              <p role="alert" className="rounded-card bg-muted p-4 text-sm font-semibold">
                {messages.admin.missingRanks(missing)}
              </p>
            ) : (
              event.round === "final" && (
                <p className="rounded-card bg-muted p-4 text-sm">{messages.admin.noPrediction}</p>
              )
            )}
            {event.round !== "final" ? (
              <PromoteForm eventId={event.id} slug={slug} />
            ) : (
              missing.length === 0 && <ComputeForm slug={slug} />
            )}
            <Link
              href={`/admin/${slug}/performances`}
              className={`${buttonVariants({ variant: "muted" })} w-full`}
            >
              {messages.admin.correct}
            </Link>
            <p className="rounded-card bg-muted p-4 text-sm text-muted-foreground">
              {messages.admin.computeNote}
            </p>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
