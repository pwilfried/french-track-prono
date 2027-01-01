import Link from "next/link";
import { notFound } from "next/navigation";

import { getCancellationEffects } from "@/application/cancel-event";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { getChallenge } from "@/application/frenchtrack";
import { getEvent } from "@/application/get-event";
import {
  nextResultToEnter,
  placeOfResultToEnter,
  type BacklogEvent,
} from "@/application/result-backlog";
import { CancelEvent, CancelledEvent } from "@/components/admin/cancel-event";
import { NextRoundCard } from "@/components/admin/next-round";
import { StepCard } from "@/components/admin/step-card";
import { ErrorNotice } from "@/components/error-notice";
import { PodiumMedals } from "@/components/podium/podium-medals";
import { buttonVariants } from "@/components/ui/button";
import { ChipStatus } from "@/components/ui/chip-status";
import { eventSteps, type Step } from "@/domain/admin-evenings";
import { eveningWhen, isNight } from "@/domain/evening-date";
import { TIME_ZONE } from "@/domain/competition";
import { countdown, eventPhase, splitDuration } from "@/domain/countdown";
import { startingEntries, type EventDetail } from "@/domain/event";
import { CountryFlag } from "@/components/athletes/country-flag";
import { MedalDot } from "@/components/game/medal-dot";
import { isValidOfficialPodium } from "@/domain/official-result";
import { numberRounds } from "@/domain/rounds";
import {
  createSupabaseCompetitionEditRepository,
  createSupabaseEventCancellationRepository,
  createSupabaseEventPredictionCounter,
  createSupabaseEventReader,
  createSupabaseFrenchTrackRepository,
  createSupabasePointsRepository,
  createSupabaseProfileRepository,
  createSupabaseResultBacklog,
} from "@/infra";

import { currentCompetition } from "../../competition";
import { messages } from "../../messages.fr";
import { ActionNotice, AdminShell } from "../competitions/admin-shell";
import { adminOnly } from "../guard";
import { chooseNextRoundAction } from "../competitions/actions";
import { cancelEventAction, restoreEventAction } from "./actions";
import { ComputeForm } from "./compute-form";
import { loadOddsForm } from "./cotes/odds-data";
import { OddsForm } from "./cotes/odds-form";
import { EventSettings } from "./event-settings";
import { FrenchTrackPickForm } from "./frenchtrack/pick-form";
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
      events: createSupabaseEventReader(client),
    }).execute({ competitionSlug: null, eventSlug: slug });
    const lines = await createSupabasePointsRepository(client).findEventScores(event.id);
    // One read for all the pseudos, whatever the number of players.
    const pseudos = await createSupabaseProfileRepository(client).findPseudos(
      lines.map((line) => line.userId),
    );
    const scores = lines
      .map((line) => ({ ...line, pseudo: pseudos.get(line.userId) ?? "?" }))
      .sort((a, b) => b.points - a.points);
    return { event, scores };
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      return "error";
    }
    throw error;
  }
}

/** The next event to enter, null when all is entered; undefined when it cannot be read. */
async function nextEvent(
  event: EventDetail,
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
): Promise<BacklogEvent | null | undefined> {
  try {
    return await nextResultToEnter({
      backlog: createSupabaseResultBacklog(client),
    }).execute({ now: new Date(), saved: event });
  } catch (error) {
    if (error instanceof UseCaseError) return undefined;
    throw error;
  }
}

/** « Épreuve 1 sur 2 à saisir » (#1303); null when not due or when it cannot be read. */
async function placeToEnter(
  event: EventDetail,
  client: Awaited<ReturnType<typeof adminOnly>>["client"],
) {
  try {
    return await placeOfResultToEnter({
      backlog: createSupabaseResultBacklog(client),
    }).execute({ now: new Date(), event });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

type Client = Awaited<ReturnType<typeof adminOnly>>["client"];

/** A step of the checklist read on its own: when it cannot be, its card says so, the page stays. */
async function step<T>(read: () => Promise<T>): Promise<T | "error"> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/** What a cancellation changes, or changed (#2302); null when it cannot be read. */
async function loadCancellationEffects(event: EventDetail, client: Client) {
  const effects = await step(() =>
    getCancellationEffects({
      cancellations: createSupabaseEventCancellationRepository(client),
    }).execute({ eventId: event.id }),
  );
  return effects === "error" ? null : effects;
}

/** What the odds and FrenchTrack cards of a final need (#1302). */
async function finalSteps(event: EventDetail, client: Client) {
  return Promise.all([
    step(() => loadOddsForm(event, client)),
    step(() =>
      getChallenge({ frenchTrack: createSupabaseFrenchTrackRepository(client) }).execute({
        eventId: event.id,
      }),
    ),
  ]);
}

const text = messages.adminEvent;
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
const date = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: TIME_ZONE,
});

/**
 * « Ce soir 19:05 · Meeting · verrou à 19:00 », or the date when it is not around tonight. A night
 * event always has its true date, « Jeudi 7 janvier 05:00 » (#3054).
 */
function whenLine(event: EventDetail, competition: string, now: Date): string {
  const when = isNight(event.startsAt) ? "other" : eveningWhen([event], now);
  const evening =
    when === "other"
      ? date.format(new Date(event.startsAt)).replace(/^./, (c) => c.toUpperCase())
      : messages.admin.when[when];
  return text.when(
    evening,
    hour.format(new Date(event.startsAt)),
    competition,
    hour.format(new Date(event.lockAt)),
  );
}

/** « Verrou dans 2 h », hot in the last hour; « Verrouillée » after. */
function LockChip({ event, now }: { event: EventDetail; now: Date }) {
  const left = countdown(now, event.lockAt);
  if (left.phase === "locked") return <ChipStatus>{text.locked}</ChipStatus>;
  const { days, hours, minutes } = splitDuration(left.remainingSeconds);
  return (
    <ChipStatus tone={left.level === "far" ? "brand" : "hot"}>
      {text.lockIn(days, hours, minutes)}
    </ChipStatus>
  );
}

function Saved() {
  return (
    <p
      role="status"
      className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
    >
      {text.saved}
    </p>
  );
}

const pageLink =
  "inline-flex min-h-11 items-center self-start text-sm font-bold text-brand underline dark:text-secondary";

/**
 * « Épreuve suivante · 200 m hommes → » after a sent sheet, in the order of « Saisir la soirée »
 * (#1208, #1303), or « Tout est saisi ».
 */
function NextToEnter({ next }: { next: BacklogEvent | null }) {
  return next ? (
    <Link href={`/admin/${next.slug}`} className={`${buttonVariants()} w-full`}>
      {messages.admin.next(messages.events.name(next.discipline, next.gender))}
    </Link>
  ) : (
    <p className="rounded-card bg-muted p-4 text-sm font-semibold">{messages.admin.allDone}</p>
  );
}

/**
 * The page of an event (#1302): its settings behind the gear, then its steps as a checklist, each done on
 * the spot — start list, odds and FrenchTrack's podium for a final, then the result at the lock.
 * The pages of each step stay as a fallback.
 */
export default async function AdminEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ enregistre?: string; erreur?: string; reglages?: string; tour?: string }>;
}) {
  const { client } = await adminOnly();
  const { slug } = await params;
  const search = await searchParams;
  const notice =
    search.erreur && search.erreur in messages.errors
      ? messages.errors[search.erreur as ErrorCode]
      : null;
  // A refused save of the settings shows in their sheet, opened again; the rest at the top.
  const settingsError = search.reglages ? notice : null;
  const savedStep = search.enregistre === "cotes" || search.enregistre === "frenchtrack";
  const loaded = await load(slug, client);

  if (loaded === "error") {
    return (
      <AdminShell title={messages.admin.title} section="results">
        <ErrorNotice retryHref={`/admin/${slug}`} message={messages.errors.RESULTS_UNAVAILABLE} />
      </AdminShell>
    );
  }

  const { event, scores } = loaded;
  // #1611: a failed count hides the chip, it does not break the checklist.
  const predictionCount = await createSupabaseEventPredictionCounter(client)
    .count(event.id)
    .catch(() => null);
  const now = new Date();
  // Times in the event's own competition.
  const competition = await currentCompetition(event.competitionSlug);
  const locked = eventPhase(now, event.lockAt) === "locked";
  const final = event.round === "final";
  const hasResult = event.results.length > 0;
  const scored = scores.length > 0;
  // One or two ranked athletes count (#2382); a gap in the places does not.
  const scorable = isValidOfficialPodium(event.results);
  const cancellation = event.cancellation ?? null;
  const roundsLeft = event.previousRounds.filter((r) => r.status !== "finished").length;
  const [[odds, challenge], effects, nextRounds] = await Promise.all([
    final ? finalSteps(event, client) : [null, null],
    final && !hasResult ? loadCancellationEffects(event, client) : null,
    final ? [] : step(() => createSupabaseCompetitionEditRepository(client).nextRounds(event.slug)),
  ]);
  // #3169: a corrected round whose athletes are already on the next start list.
  const listToCheck =
    search.tour === "a-verifier" && nextRounds !== "error"
      ? nextRounds.find((r) => r.chosen)
      : undefined;
  const entries = startingEntries(event).length;
  const steps = eventSteps({
    locked,
    final,
    result: hasResult,
    startList: entries > 0,
    odds: !!odds && odds !== "error" && odds.odds !== null,
    frenchTrack: !!challenge && challenge !== "error" && !!challenge.podium,
    cancelled: cancellation !== null,
    roundsLeft: roundsLeft > 0,
  });
  // #1208, #1303: once a sheet is sent, how many players it scored, then on to the next event.
  const sent = !!search.enregistre && !savedStep && hasResult;
  const next = sent || cancellation ? await nextEvent(event, client) : undefined;
  const place = locked && !hasResult && !cancellation ? await placeToEnter(event, client) : null;
  const name = (id: string) => event.entries.find((e) => e.athleteId === id);
  const startListStatus: Record<Step, string> = {
    done: text.startList.done(entries),
    missing: text.startList.missing,
    later: text.startList.later,
    none: text.startList.later,
  };
  const frenchTrackStatus: Record<Step, string> = {
    done: text.frenchTrack.done,
    missing: text.frenchTrack.missing,
    later: text.frenchTrack.later,
    none: text.frenchTrack.none,
  };
  const resultStatus: Record<Step, string> = {
    done: text.result.done,
    missing: text.result.missing,
    later: text.result.later,
    none: text.result.later,
  };
  const oddsSet = odds && odds !== "error" ? (odds.odds?.proposed.length ?? 0) : 0;

  return (
    <AdminShell
      title={messages.events.name(event.discipline, event.gender)}
      back={{ href: "/admin", label: text.back }}
      kicker={place && messages.admin.placeToEnter(place.place, place.of)}
      action={
        <EventSettings
          // A new address (saved, refused) starts the sheet again: closed, or open on its error.
          key={JSON.stringify(search)}
          event={event}
          locked={locked}
          hasResult={hasResult}
          error={settingsError}
          asked={!!search.reglages}
        />
      }
      section="results"
    >
      <header className="-mt-3 flex flex-col gap-2">
        {!final && (
          <p className="text-sm font-boldr text-muted-foreground">
            {messages.rounds.name[event.round]}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{whenLine(event, competition.name, now)}</p>
        <div className="flex flex-wrap gap-2">
          <LockChip event={event} now={now} />
          {predictionCount !== null && (
            <ChipStatus tone="neutral">{text.predictions(predictionCount)}</ChipStatus>
          )}
        </div>
        {final && roundsLeft > 0 && !locked && !cancellation && (
          <p className="rounded-2xl bg-gold-soft px-3.5 py-3 text-sm font-semibold text-gold-ink">
            {messages.rounds.finalClosed(roundsLeft)}
          </p>
        )}
        {event.previousRounds.length > 0 && (
          <nav aria-label={messages.rounds.previousLinks} className="flex flex-wrap gap-2">
            {numberRounds(event.previousRounds).map((round) => (
              <Link
                key={round.slug}
                href={`/admin/${round.slug}`}
                className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold"
              >
                {round.status === "finished"
                  ? messages.rounds.label(round.round, round.number)
                  : messages.rounds.withoutResult(messages.rounds.label(round.round, round.number))}
              </Link>
            ))}
          </nav>
        )}
        {sent && final && !notice ? (
          <p
            role="status"
            className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
          >
            {messages.admin.sent(scores.length)}
          </p>
        ) : (
          <ActionNotice
            saved={!!search.enregistre && !savedStep}
            error={settingsError ? null : notice}
          />
        )}
        {listToCheck && (
          <div className="rounded-2xl bg-gold-soft px-3.5 pt-3 pb-1 text-sm font-semibold text-gold-ink">
            <p>{messages.rounds.checkNextList}</p>
            <Link
              href={`/admin/${listToCheck.slug}/depart`}
              className="inline-flex min-h-11 items-center font-bold underline"
            >
              {messages.rounds.openNextList}
            </Link>
          </div>
        )}
        {cancellation && (
          <CancelledEvent
            slug={slug}
            cancellation={cancellation}
            effects={effects}
            action={restoreEventAction}
          />
        )}
        {next !== undefined && <NextToEnter next={next} />}
      </header>

      <div className="flex flex-col gap-3 pb-6">
        <StepCard
          id="depart"
          number={1}
          title={text.startList.title}
          step={steps.startList}
          status={startListStatus[steps.startList]}
        >
          <Link href={`/admin/${slug}/depart`} className={pageLink}>
            {text.startList.edit}
          </Link>
        </StepCard>

        {!final &&
          (nextRounds === "error" ? (
            <p className="text-sm">{messages.errors.COMPETITIONS_UNAVAILABLE}</p>
          ) : (
            <NextRoundCard slug={slug} rounds={nextRounds} action={chooseNextRoundAction} />
          ))}

        {final && (
          <StepCard
            id="cotes"
            number={2}
            title={text.odds.title}
            step={steps.odds}
            status={
              steps.odds === "later"
                ? text.odds.later
                : locked && oddsSet === 0
                  ? text.odds.closed
                  : text.odds.count(oddsSet, entries)
            }
            foldable
            open={search.enregistre === "cotes" || steps.odds === "missing"}
          >
            {search.enregistre === "cotes" && <Saved />}
            {odds === "error" ? (
              <p className="text-sm">{text.unavailable}</p>
            ) : (
              odds &&
              !locked &&
              !cancellation &&
              entries > 0 && (
                <>
                  {odds.suggestion && <p className="text-sm">{text.odds.intro}</p>}
                  <div className="-mx-3.5">
                    <OddsForm
                      eventId={event.id}
                      slug={slug}
                      initial={odds.odds}
                      suggestion={odds.suggestion}
                      startList={odds.startList}
                      from="event"
                      compact
                    />
                  </div>
                </>
              )
            )}
            <Link href={`/admin/${slug}/cotes`} className={pageLink}>
              {text.odds.page}
            </Link>
          </StepCard>
        )}

        {final && (
          <StepCard
            id="frenchtrack"
            number={3}
            title={text.frenchTrack.title}
            step={steps.frenchTrack}
            status={frenchTrackStatus[steps.frenchTrack]}
            foldable
            open={
              search.enregistre === "frenchtrack" ||
              (steps.frenchTrack === "missing" && steps.odds !== "missing")
            }
          >
            {search.enregistre === "frenchtrack" && <Saved />}
            {challenge === "error" ? (
              <p className="text-sm">{text.unavailable}</p>
            ) : (
              <>
                {challenge?.podium && (
                  <ol aria-label={text.frenchTrack.title} className="flex flex-col gap-1 text-sm">
                    {(["first", "second", "third"] as const).map((place, index) => {
                      const athlete = name(challenge.podium![place]);
                      return (
                        <li key={place} className="font-semibold">
                          <MedalDot rank={index + 1} size="sm" className="align-middle" />{" "}
                          {athlete ? <CountryFlag code={athlete.countryCode} /> : null}{" "}
                          {athlete?.name ?? "?"}
                        </li>
                      );
                    })}
                  </ol>
                )}
                {!locked && !cancellation && entries >= 3 && (
                  <FrenchTrackPickForm
                    eventId={event.id}
                    slug={slug}
                    startList={startingEntries(event)}
                    initial={challenge?.podium ?? null}
                    from="event"
                  />
                )}
              </>
            )}
            <Link href={`/admin/${slug}/frenchtrack`} className={pageLink}>
              {text.frenchTrack.page}
            </Link>
          </StepCard>
        )}

        {cancellation ? (
          <p className="text-sm text-muted-foreground">{text.cancellation.noResult}</p>
        ) : (
          <StepCard
            id="resultat"
            number={final ? 4 : 2}
            title={text.result.title}
            step={steps.result}
            status={resultStatus[steps.result]}
          >
            {!hasResult ? (
              <>
                <p className="text-sm">{messages.admin.noSheet}</p>
                {/* #1063: saving a result before the lock locks the event at once. */}
                {!locked && <LockWarning />}
                <Link
                  href={`/admin/${slug}/performances`}
                  className={`${buttonVariants({ variant: locked ? "default" : "muted" })} w-full`}
                >
                  {messages.admin.enterSheet}
                </Link>
                {final && (
                  <CancelEvent
                    slug={slug}
                    subtitle={text.cancellation.subtitle(
                      messages.events.name(event.discipline, event.gender),
                      hour.format(new Date(event.startsAt)),
                    )}
                    effects={effects}
                    postponeHref={`/admin/${slug}?reglages=1`}
                    action={cancelEventAction}
                  />
                )}
              </>
            ) : (
              <>
                <div className="rounded-card border border-border bg-background p-4">
                  <PodiumMedals results={event.results} />
                </div>
                <p
                  role="status"
                  className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
                >
                  {scored ? messages.admin.computed(scores.length) : messages.admin.resultSaved}
                </p>
                {scored ? (
                  <ScoreTable lines={scores} title={messages.admin.detail} />
                ) : !scorable ? (
                  <p role="alert" className="rounded-card bg-muted p-4 text-sm font-semibold">
                    {messages.errors.RESULT_INCOMPLETE}
                  </p>
                ) : (
                  final && (
                    <p className="rounded-card bg-muted p-4 text-sm">
                      {messages.admin.noPrediction}
                    </p>
                  )
                )}
                {!final ? (
                  nextRounds === "error" || nextRounds.some((r) => r.chosen) ? (
                    <PromoteForm eventId={event.id} slug={slug} />
                  ) : (
                    nextRounds.length > 0 && (
                      <p className="text-sm">{messages.rounds.promoteAfterChoice}</p>
                    )
                  )
                ) : (
                  scorable && <ComputeForm slug={slug} />
                )}
                <Link
                  href={`/admin/${slug}/performances`}
                  className={`${buttonVariants({ variant: "muted" })} w-full`}
                >
                  {messages.admin.correct}
                </Link>
                <p className="text-sm text-muted-foreground">{messages.admin.computeNote}</p>
              </>
            )}
          </StepCard>
        )}
      </div>
    </AdminShell>
  );
}
