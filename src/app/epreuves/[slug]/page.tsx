import Link from "next/link";

import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getEvent } from "@/application/get-event";
import { getEventOdds } from "@/application/set-event-odds";
import { getEventLeagueJokers, getSpyTrend } from "@/application/league-jokers";
import { listMyLeagues, type League } from "@/application/leagues";
import { listPredictionLeagues, type PredictionLeague } from "@/application/prediction-leagues";
import { getMyPrediction, listMyPodiumGaps, type Prediction } from "@/application/save-prediction";
import { Animal } from "@/components/band/animal";
import { ChevronLeft } from "@/components/game/icons";
import { buttonVariants } from "@/components/ui/button";
import { LockBanner } from "@/components/countdown/lock-banner";
import { ErrorNotice } from "@/components/error-notice";
import { AddToMyLeagueForm } from "@/components/leagues/league-forms";
import {
  PredictionLeaguesBlock,
  type JokerEvent,
  type LeagueJokersView,
} from "@/components/leagues/prediction-leagues";
import { OfficialPodium } from "@/components/final-result/official-podium";
import { PodiumMedals } from "@/components/podium/podium-medals";
import { PodiumPicker, type PickerAthlete } from "@/components/podium/podium-picker";
import { eveningChainNext, type ChainNext } from "@/components/my-predictions/href";
import { animalOrHare } from "@/domain/band";
import { parisDay, TIME_ZONE } from "@/domain/competition";
import { eventPhase } from "@/domain/countdown";
import { isOpenEvent, podiumNames, startingEntries, type EventDetail } from "@/domain/event";
import { formatMark, tidyMark } from "@/domain/discipline";
import { disciplineRulesOf } from "@/domain/discipline-rules";
import { jokerValuesOf } from "@/domain/joker-values";
import { cocoricoAllowed, FRANCE } from "@/domain/league-jokers";
import { pickChoices } from "@/domain/odds";
import { sortStartList } from "@/domain/start-list";
import { canPredictRound } from "@/domain/rounds";
import {
  draftFromPodium,
  emptyDraft,
  isComplete,
  OTHER_ATHLETE,
  type Podium,
} from "@/domain/podium-draft";
import type { PodiumGap } from "@/domain/podium-gap";
import { athleteHref } from "@/domain/redirect";
import {
  createPublicSupabaseClient,
  createSupabaseLeagueJokerRepository,
  createSupabaseLeagueRepository,
  createSupabaseOddsRepository,
  createSupabasePredictionLeagueRepository,
  createSupabasePredictionRepository,
  type CurrentUser,
} from "@/infra";

import { currentCompetition } from "../../competition";
import { messages } from "../../messages.fr";
import { loadJokersInPlay } from "../../jokers-in-play";
import { loadScale } from "../../scale";
import { logReadFailure } from "../../read-or";
import { paramText } from "../../search-params";
import { getCurrentUser, getSessionClient } from "../../session";
import { playLeagueJokerAction, savePredictionLeaguesAction } from "./actions";
import { CancelledSection } from "./cancelled-section";
import { ChallengeSection } from "./challenge-section";
import { ForgetPodium } from "./forget-podium";
import { PredictionForm } from "./prediction-form";
import { PreviousRounds } from "./previous-rounds";
import { FinalResultSection } from "./final-result-section";
import { PhotoFinishSection } from "./photo-finish-section";
import { RevealHidden, RevealSection } from "./reveal-section";
import { WhatIsIt } from "./what-is-it";
import { publicEventReader } from "../../public-data";
import { playerRanking } from "../../player-ranking";
import { SuspensionBanner } from "@/components/sanctions/suspension";
import { loadSuspension, withSuspension } from "../../suspension";

async function loadEvent(slug: string): Promise<EventDetail | "error"> {
  try {
    const events = publicEventReader();
    // Event slugs are unique: the event opens whatever its competition.
    return await getEvent({ events }).execute({ competitionSlug: null, eventSlug: slug });
  } catch (error) {
    if (error instanceof UseCaseError) {
      if (error.code === "EVENT_NOT_FOUND") notFound();
      // The whole page shows the error: its log says which read failed and why (#1815).
      logReadFailure("event", error);
      return "error";
    }
    throw error;
  }
}

/**
 * What the picker offers: the start list, or with odds the proposed athletes and « autre
 * athlète »; null while the odds of a competition that plays with them are not set.
 */
async function loadChoices(event: EventDetail): Promise<PickerAthlete[] | null> {
  if (!event.oddsRequired) return startingEntries(event);
  try {
    const odds = createSupabaseOddsRepository(createPublicSupabaseClient());
    const found = await getEventOdds({ odds }).execute({ eventId: event.id });
    if (!found.odds) return null;
    const unit = event.markUnit;
    const tidy = (mark: string | null) => (mark && unit ? tidyMark(mark, unit) : mark);
    const marks = new Map(
      [...found.marks].map(([id, m]) => [id, { pr: tidy(m.pr), sb: tidy(m.sb) }] as const),
    );
    return pickChoices(startingEntries(event), found.odds, marks, messages.picker.other);
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/** The player's prediction, null when none, "error" when it cannot be read. */
async function loadMyPrediction(
  userId: string,
  eventId: string,
): Promise<Prediction | null | "error"> {
  try {
    const predictions = createSupabasePredictionRepository(await getSessionClient());
    return await getMyPrediction({ predictions }).execute({ userId, eventId });
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/** The athletes of my podium to replace (#3050); empty when they cannot be read. */
async function loadGaps(userId: string, eventId: string): Promise<PodiumGap[]> {
  try {
    const predictions = createSupabasePredictionRepository(await getSessionClient());
    const gaps = await listMyPodiumGaps({ predictions }).execute({ userId });
    return gaps.filter((g) => g.eventId === eventId);
  } catch (error) {
    if (error instanceof UseCaseError) return [];
    throw error;
  }
}

/** The player's leagues; "error" when they cannot be read. */
async function loadMyLeagues(): Promise<League[] | "error"> {
  try {
    const leagues = createSupabaseLeagueRepository(await getSessionClient());
    return await listMyLeagues({ leagues }).execute();
  } catch (error) {
    if (error instanceof UseCaseError) return "error";
    throw error;
  }
}

/**
 * The player's leagues counting the competition, with whether the podium counts there (#1068);
 * null when they cannot be read: the podium still counts in the general ranking.
 */
async function loadPredictionLeagues(
  userId: string,
  competitionSlug: string,
  eventId: string,
  hasPrediction: boolean,
): Promise<PredictionLeague[] | null> {
  try {
    const client = await getSessionClient();
    return await listPredictionLeagues({
      leagues: createSupabaseLeagueRepository(client),
      predictionLeagues: createSupabasePredictionLeagueRepository(client),
      ranking: playerRanking(client),
      jokers: createSupabaseLeagueJokerRepository(client),
    }).execute({ userId, competitionSlug, eventId, hasPrediction });
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * What « Chrono » and « Cocorico » need to know of the event (#1248): its discipline with the
 * margin of its competition (#1320), and the
 * French athletes of my saved podium, the card greyed at a national competition or without a
 * French athlete entered.
 */
function jokerEventOf(
  event: EventDetail,
  podium: Podium,
  national: boolean,
  scale: Record<string, number>,
): JokerEvent {
  const margin = disciplineRulesOf(scale, event.discipline)?.chronoMargin;
  const countries = event.entries.map((e) => e.countryCode);
  const mine = [podium.first, podium.second, podium.third];
  return {
    chrono:
      event.markUnit && event.markFamily && event.markRange && margin !== undefined
        ? {
            discipline: event.discipline,
            unit: event.markUnit,
            family: event.markFamily,
            margin,
            range: event.markRange,
          }
        : null,
    cocorico: {
      off: national ? "national" : cocoricoAllowed({ national, countries }) ? null : "none",
      french: event.entries
        .filter((e) => e.countryCode === FRANCE && mine.includes(e.athleteId))
        .sort((a, b) => mine.indexOf(a.athleteId) - mine.indexOf(b.athleteId))
        .map((e) => e.name),
      feminine: event.gender === "F",
    },
  };
}

/**
 * My jokers of the open event in each league counting it (#1090), with the trend of a spy played
 * there; empty when they cannot be read: the podium still saves.
 */
async function loadEventJokers(
  userId: string,
  eventId: string,
  leagues: PredictionLeague[],
  choices: PickerAthlete[],
): Promise<Record<string, LeagueJokersView>> {
  try {
    const client = await getSessionClient();
    const jokers = createSupabaseLeagueJokerRepository(client);
    const found = await getEventLeagueJokers({ jokers }).execute({
      userId,
      leagueIds: leagues.map((l) => l.id),
      event: { id: eventId, open: true },
    });
    const nameOf = (id: string) =>
      id === OTHER_ATHLETE
        ? messages.leagueJokers.other
        : (choices.find((c) => c.athleteId === id)?.name ?? messages.leagueJokers.other);
    const views = await Promise.all(
      found.map(async ({ leagueId, hand }) => {
        const trend =
          hand.onEvent === "spy"
            ? await getSpyTrend({ jokers }).execute({ leagueId, eventId })
            : null;
        const view: LeagueJokersView = {
          hand,
          spy: trend && {
            places: trend.map(({ place, athleteId }) => ({ place, name: nameOf(athleteId) })),
          },
        };
        return [leagueId, view] as const;
      }),
    );
    return Object.fromEntries(views);
  } catch (error) {
    if (error instanceof UseCaseError) return {};
    throw error;
  }
}

/** « samedi 23 novembre à 19:00 », Paris time: the start of the event, its lock. */
/** The anchor of « Ce qu'ont pronostiqué les joueurs ». */
const REVEAL_ANCHOR = "pronos-joueurs";

const parisDateTime = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});
/** « mardi 1 déc. », Paris time: the day of a final in its header once the result is in. */
const longDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: TIME_ZONE,
});

/** « 20:40 », Paris time: the hour of an open event under its competition. */
const parisTime = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/** Until when the leagues of a podium change (#1068). */
const lockLabel = (lockAt: string) => parisDateTime.format(new Date(lockAt));

/**
 * A suggestion under the podium for a player in no league of the competition (#375): create a
 * private or public one, join a public one, or add the competition to a league he created.
 * Predicting never waits for it.
 */
function LeagueSuggestion({
  competitionSlug,
  competitionName,
  owned,
  back,
}: {
  competitionSlug: string;
  competitionName: string;
  owned: League[];
  back: string;
}) {
  return (
    <section
      aria-labelledby="league-suggestion"
      className="mx-4 flex flex-col gap-3 rounded-card bg-brand-soft p-4 text-brand-ink"
    >
      <h2 id="league-suggestion" className="font-display text-xl font-extrabold">
        {messages.prediction.leagueTitle}
      </h2>
      <p className="text-sm leading-relaxed">{messages.prediction.leagueText(competitionName)}</p>
      <div className="grid gap-2">
        <Link href={`/ligues/creer?competition=${competitionSlug}`} className={buttonVariants()}>
          {messages.prediction.leagueCreate}
        </Link>
        <Link
          href={`/ligues/creer?competition=${competitionSlug}&publique=1`}
          className={buttonVariants({ variant: "outline" })}
        >
          {messages.prediction.leagueCreatePublic}
        </Link>
      </div>
      {owned.map((league) => (
        <AddToMyLeagueForm
          key={league.id}
          leagueId={league.id}
          leagueName={league.name}
          competitionSlug={competitionSlug}
          back={back}
        />
      ))}
      <Link href="/ligues" className={`${buttonVariants({ variant: "outline" })} w-full`}>
        {messages.prediction.leagueJoin}
      </Link>
    </section>
  );
}

async function PredictionSection({
  event,
  slug,
  user,
  open,
  choices,
  competitionSlug,
  competitionName,
  leagues,
  mine,
  predictionLeagues,
  requestedLeague,
  national,
  chainNext,
  suspended = false,
}: {
  event: EventDetail;
  slug: string;
  user: CurrentUser | null;
  open: boolean;
  choices: PickerAthlete[] | null;
  competitionSlug: string;
  competitionName: string;
  /** The player's leagues (read for an open event only), or "error". */
  leagues: League[] | "error";
  /** The player's prediction (read with the leagues), null when none, "error" when unreadable. */
  mine: Prediction | null | "error";
  /** The player's leagues counting the competition (#1068); null when unreadable. */
  predictionLeagues: PredictionLeague[] | null;
  /** The league in `?ligue` (#1147): the prediction counts there by default. */
  requestedLeague?: string;
  /** A national competition (« France »): no Cocorico there (#1248). */
  national: boolean;
  /** Chaining the evening of « Mes pronos » (#1445): where a save leads. */
  chainNext?: ChainNext;
  /** The player is suspended (#2387): they read the event and their podium, nothing more. */
  suspended?: boolean;
}) {
  const back = `/epreuves/${slug}`;

  // A final opens once its semi-finals are run: the start list is only known then.
  if (open && !canPredictRound(event.round, event.previousRounds)) {
    return <p className="mx-4 rounded-card bg-muted p-4">{messages.errors.ROUND_NOT_READY}</p>;
  }
  if (!choices) {
    return open ? (
      <p className="mx-4 rounded-card bg-muted p-4">{messages.errors.ODDS_NOT_READY}</p>
    ) : null;
  }

  if (!user) {
    return (
      <div className="mx-4 flex flex-col gap-3 rounded-card bg-muted p-4">
        <p>
          <strong className="block">{messages.prediction.visitorTitle}</strong>
          {messages.prediction.visitorText}
        </p>
        <Link
          href={`/connexion?next=${encodeURIComponent(back)}`}
          className={`${buttonVariants()} w-full`}
        >
          {messages.prediction.signIn}
        </Link>
      </div>
    );
  }

  if (mine === "error") return <ErrorNotice retryHref={back} />;
  // Leagues that cannot be read only hide the suggestion: predicting never waits for them.
  const suggestion =
    open &&
    leagues !== "error" &&
    !leagues.some((l) => l.competitionSlugs.includes(competitionSlug)) ? (
      <LeagueSuggestion
        competitionSlug={competitionSlug}
        competitionName={competitionName}
        owned={leagues.filter((l) => l.ownerId === user.userId)}
        back={back}
      />
    ) : null;
  const draft = mine ? draftFromPodium(mine.podium) : emptyDraft();
  const unit = event.markUnit;
  const markText = (value: number | null | undefined) =>
    value != null && unit ? formatMark(value, unit) : "";
  const marks = {
    first: markText(mine?.marks?.first),
    second: markText(mine?.marks?.second),
    third: markText(mine?.marks?.third),
  };

  // An athlete who left since keeps their name on a podium that can no longer change.
  const names = Object.fromEntries(podiumNames(event));
  const saved = mine && (
    <>
      <PodiumPicker athletes={choices} initialDraft={draft} names={names} disabled />
      {mine.marks && (
        <dl className="mx-4 flex flex-col gap-1 rounded-2xl bg-muted px-3.5 py-3 text-sm">
          {(["first", "second", "third"] as const).map((slot) => {
            const id = mine.podium[slot];
            const name = choices.find((c) => c.athleteId === id)?.name ?? names[id];
            return marks[slot] && name ? (
              <div key={slot} className="flex justify-between gap-3">
                <dt>{messages.picker.markLabel(name)}</dt>
                <dd className="font-mono font-bold">{marks[slot]}</dd>
              </div>
            ) : null;
          })}
        </dl>
      )}
    </>
  );

  if (open && suspended) {
    return (
      <div className="flex flex-col gap-3">
        {saved}
        <p className="mx-4 text-sm text-game-ink-soft">
          {mine ? messages.sanctions.podiumKept : messages.sanctions.watchOnly}
        </p>
        <div className="px-4">
          <button
            type="button"
            disabled
            className="min-h-[52px] w-full rounded-xl bg-game-tile px-4 text-base font-bold text-game-ink-soft"
          >
            {messages.sanctions.predictionClosed}
          </button>
        </div>
      </div>
    );
  }
  if (open) {
    // An athlete who can no longer be picked leaves their step empty, to fill again (#3050).
    const known = new Set(choices.map((c) => c.athleteId));
    const kept = (id: string | null) => (id !== null && known.has(id) ? id : null);
    const openDraft = {
      first: kept(draft.first),
      second: kept(draft.second),
      third: kept(draft.third),
    };
    const incomplete = mine !== null && !isComplete(openDraft);
    const [scale, jokersInPlay, jokers, gaps] = await Promise.all([
      loadScale(competitionSlug),
      loadJokersInPlay(),
      mine && predictionLeagues && predictionLeagues.length > 0
        ? loadEventJokers(user.userId, event.id, predictionLeagues, choices)
        : {},
      incomplete ? loadGaps(user.userId, event.id) : undefined,
    ]);
    return (
      <div className="flex flex-col gap-5">
        <PredictionForm
          eventId={event.id}
          slug={slug}
          athletes={choices}
          initial={{ draft: openDraft, marks }}
          gaps={gaps}
          gender={event.gender}
          markUnit={event.markUnit}
          markFamily={event.markFamily}
          markRange={event.markRange}
          discipline={event.discipline}
          tolerance={disciplineRulesOf(scale, event.discipline)?.tolerance}
          scale={scale}
          jokersInPlay={jokersInPlay}
          chainNext={chainNext}
          leagues={
            predictionLeagues && {
              list: predictionLeagues,
              lockLabel: lockLabel(event.lockAt),
              save: savePredictionLeaguesAction.bind(null, slug, event.id),
              jokers,
              play: playLeagueJokerAction.bind(null, slug, event.id),
              jokerEvent: mine
                ? {
                    ...jokerEventOf(event, mine.podium, national, scale),
                    values: jokerValuesOf(scale),
                  }
                : undefined,
              requested: requestedLeague,
            }
          }
        />
        {suggestion}
      </div>
    );
  }
  if (!mine) {
    return (
      <p className="mx-4 rounded-2xl bg-muted px-3.5 py-3 text-sm text-muted-foreground">
        {messages.prediction.none}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {saved}
      {predictionLeagues && predictionLeagues.length > 0 && (
        <PredictionLeaguesBlock
          leagues={predictionLeagues}
          locked
          lockLabel={lockLabel(event.lockAt)}
        />
      )}
    </div>
  );
}

async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    ligue?: string | string[];
    soiree?: string | string[];
    duel?: string | string[];
  }>;
}) {
  const { slug } = await params;
  const { ligue, soiree, duel } = await searchParams;
  const requestedLeague = typeof ligue === "string" && ligue !== "" ? ligue : undefined;
  const chainNext = eveningChainNext(paramText(soiree), slug);
  // The player is read while the event is.
  const [loaded, user, suspension] = await Promise.all([
    loadEvent(slug),
    getCurrentUser(),
    loadSuspension(),
  ]);
  const suspended = suspension !== null;

  if (loaded === "error") {
    return (
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-8">
        <ErrorNotice retryHref={`/epreuves/${slug}`} />
      </main>
    );
  }

  const event = loaded;
  const winner = event.results.find((result) => result.rank === 1);
  // Times and points follow the event's own competition.
  const [competition, choices] = await Promise.all([
    currentCompetition(event.competitionSlug),
    loadChoices(event),
  ]);
  const open = isOpenEvent(event, new Date());
  const cancelled = !!event.cancellation;
  // The picker already lists the athletes of an open event for a signed-in player. Their leagues,
  // and prediction do not depend on one another: read together.
  const readsPrediction =
    !cancelled && !!choices && !(open && !canPredictRound(event.round, event.previousRounds));
  const [leagues, mine] = await Promise.all([
    user && open ? loadMyLeagues() : [],
    user && readsPrediction ? loadMyPrediction(user.userId, event.id) : null,
  ]);
  // Where the podium counts (#1068): offered while open, told once locked.
  const predictionLeagues =
    user && readsPrediction && mine !== "error" && (open || mine)
      ? await loadPredictionLeagues(user.userId, competition.slug, event.id, !!mine)
      : null;
  const showStartList = !(user && open) || suspended;
  const markOf = new Map(event.results.map((result) => [result.athleteId, result.mark]));
  const startList = sortStartList(startingEntries(event), event.markUnit);
  const bySeasonBest = !!event.markUnit && startList.some((entry) => entry.seasonBest);

  if (winner) {
    return (
      <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
        {user && <ForgetPodium eventId={event.id} />}
        <header className="px-4 pt-4 pb-5">
          <div className="mx-auto flex max-w-md flex-col gap-2">
            <Link
              href={`/competitions?competition=${competition.slug}&jour=${parisDay(event.startsAt)}`}
              aria-label={messages.event.back}
              className="inline-flex size-11 items-center justify-center self-start rounded-full bg-game-tile"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4">
                <path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth={2} />
              </svg>
            </Link>
            <div className="flex items-center gap-3">
              {/* The animal of its family (#800), the hare for a relay; decorative. */}
              <Animal kind={animalOrHare(event.markFamily)} className="size-10 shrink-0" />
              <div className="min-w-0">
                <h1 className="font-game text-4xl leading-none font-black break-words uppercase">
                  {messages.events.name(event.discipline, event.gender)}
                </h1>
                <p className="mt-1 text-sm text-game-ink-soft">
                  {messages.finalResult.subtitle(
                    competition.name,
                    longDay.format(new Date(event.startsAt)),
                  )}
                </p>
              </div>
            </div>
          </div>
        </header>
        <OfficialPodium results={event.results} gender={event.gender} />
        <div className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6">
          <SuspensionBanner />
          {user ? (
            <FinalResultSection event={event} slug={slug} user={user} />
          ) : (
            <div className="text-foreground">
              <PredictionSection
                event={event}
                slug={slug}
                user={user}
                open={false}
                choices={choices}
                competitionSlug={competition.slug}
                competitionName={competition.name}
                leagues={[]}
                mine={null}
                predictionLeagues={null}
                national={competition.scope === "france"}
              />
            </div>
          )}
          {user && (
            <div className="-mx-4 empty:hidden">
              <ChallengeSection event={event} slug={slug} user={user} />
            </div>
          )}
          {/* The earlier rounds stay, folded (#1453, Prince's answer of 12 Dec 2026). */}
          <PreviousRounds rounds={event.previousRounds} slug={slug} tone="game" />
          {/* Once the result is in, the start list folds away (#1453). */}
          <details className="rounded-[14px] bg-game-card ring-1 ring-game-edge">
            <summary className="flex min-h-12 cursor-pointer items-center px-4 font-semibold">
              {messages.finalResult.entries(startList.length)}
            </summary>
            <ul aria-label={messages.event.startList} className="flex flex-col px-4 pb-2">
              {startList.map((entry) => (
                <li
                  key={entry.athleteId}
                  className="flex min-h-11 items-center gap-3 border-t border-game-edge"
                >
                  <span className="w-10 shrink-0 text-xs text-game-ink-soft">
                    {entry.countryCode}
                  </span>
                  <Link
                    href={athleteHref(entry.slug, `/epreuves/${slug}`)}
                    className="min-w-0 flex-1 font-semibold break-words"
                  >
                    {entry.name}
                  </Link>
                  <span className="font-game text-base tabular-nums">
                    {markOf.get(entry.athleteId) ?? ""}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="border-b border-game-line px-3 py-2.5">
        <div className="mx-auto flex max-w-md items-center gap-2 lg:max-w-5xl">
          <Link
            href={`/competitions?competition=${competition.slug}&jour=${parisDay(event.startsAt)}`}
            aria-label={messages.event.backLabel}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-game-card ring-1 ring-game-edge focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-game-ink"
          >
            <ChevronLeft className="size-[18px]" strokeWidth={2.4} />
          </Link>
          <span className="min-w-0 text-sm font-bold break-words text-game-ink-soft">
            {competition.name}
          </span>
        </div>
      </div>
      {user && !cancelled && (
        <PhotoFinishSection event={event} userId={user.userId} requested={paramText(duel)} />
      )}
      <header className="px-4 pt-4">
        <div className="mx-auto flex max-w-md flex-col gap-4 lg:max-w-5xl">
          <SuspensionBanner />
          <div className="flex items-center gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="text-sm text-game-ink-soft">
                {messages.event.openWhen(
                  longDay.format(new Date(event.startsAt)),
                  parisTime.format(new Date(event.startsAt)),
                )}
              </p>
              <h1 className="font-game text-[46px] leading-[0.92] font-black break-words uppercase">
                {messages.events.name(event.discipline, event.gender)}
              </h1>
              <WhatIsIt
                event={event}
                family={event.markFamily}
                className="mt-1 self-start bg-game-card"
              />
            </div>
            {/* The animal of its family (#800), the hare for a relay; decorative. */}
            <Animal kind={animalOrHare(event.markFamily)} className="size-[72px] shrink-0" />
          </div>
          {cancelled ? null : event.status === "upcoming" ? (
            <LockBanner lockAt={event.lockAt} />
          ) : (
            <span className="self-start rounded-full bg-game-inset px-3 py-1 text-xs font-bold">
              {messages.events.status[event.status]}
            </span>
          )}
          {event.subDisciplines.length > 0 && (
            <section aria-labelledby="combined-title" className="flex flex-col gap-2">
              <h2
                id="combined-title"
                className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
              >
                {messages.event.combined(event.subDisciplines.length)}
              </h2>
              <ol className="flex flex-wrap gap-1.5">
                {event.subDisciplines.map((discipline, index) => (
                  <li
                    key={`${index}-${discipline}`}
                    className="rounded-full border border-border bg-card px-3 py-1 text-sm font-semibold"
                  >
                    <span className="font-mono text-xs text-muted-foreground">{index + 1}</span>{" "}
                    {discipline}
                  </li>
                ))}
              </ol>
              <p className="text-sm text-muted-foreground">{messages.event.combinedNote}</p>
            </section>
          )}
          {event.results.length > 0 && (
            <div className="rounded-card border border-border bg-card p-4 lg:max-w-md">
              <PodiumMedals results={event.results} />
            </div>
          )}
        </div>
      </header>

      {/* From 1024 px (#990) the start list stands beside the podium; below, it comes after. */}
      <div className="mx-auto w-full max-w-md lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col">
          <PreviousRounds rounds={event.previousRounds} slug={slug} tone="plain" />

          <section className="mx-auto w-full max-w-md pt-6" aria-label={messages.picker.podium}>
            {user && !open && <ForgetPodium eventId={event.id} />}
            {event.cancellation ? (
              <CancelledSection event={event} cancellation={event.cancellation} user={user} />
            ) : (
              <PredictionSection
                event={event}
                slug={slug}
                user={user}
                open={open}
                choices={choices}
                competitionSlug={competition.slug}
                competitionName={competition.name}
                leagues={leagues}
                mine={mine}
                predictionLeagues={predictionLeagues}
                requestedLeague={requestedLeague}
                national={competition.scope === "france"}
                chainNext={chainNext}
                suspended={suspended}
              />
            )}
          </section>

          {user && !cancelled && (
            <div className="mx-auto w-full max-w-md pt-6 empty:hidden">
              <ChallengeSection event={event} slug={slug} user={user} />
            </div>
          )}

          {/* A final cancelled before its lock keeps the podiums of the others hidden. */}
          {user && !(cancelled && eventPhase(new Date(), event.lockAt) === "open") && (
            <section id={REVEAL_ANCHOR} className="mx-auto w-full max-w-md scroll-mt-4 pt-6">
              {open ? (
                <RevealHidden />
              ) : (
                <RevealSection event={event} slug={slug} user={user} ligue={requestedLeague} />
              )}
            </section>
          )}
        </div>
        {showStartList && (
          <div className="mx-auto flex w-full min-w-0 max-w-md flex-col gap-3 px-4 py-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="font-game text-2xl leading-none font-black uppercase">
                {messages.event.startList}
              </h2>
              {bySeasonBest && (
                <p className="text-xs text-game-ink-soft">{messages.event.startListOrder}</p>
              )}
            </div>
            {startList.length === 0 ? (
              <p className="rounded-card bg-muted p-4">{messages.event.startListEmpty}</p>
            ) : (
              <ul aria-label={messages.event.startList} className="flex flex-col gap-2">
                {startList.map((entry) => (
                  <li
                    key={entry.athleteId}
                    className="flex min-h-14 items-center gap-2.5 rounded-[14px] bg-game-card px-3 py-2 ring-1 ring-game-edge"
                  >
                    <span
                      aria-hidden="true"
                      className="w-10 shrink-0 rounded-md bg-game-inset py-0.5 text-center text-xs font-extrabold"
                    >
                      {entry.countryCode}
                    </span>
                    <Link
                      href={athleteHref(entry.slug, `/epreuves/${slug}`)}
                      className="min-w-0 flex-1 break-words font-bold underline-offset-2 hover:underline"
                    >
                      {entry.name}
                    </Link>
                    <span className="font-game text-base font-extrabold tabular-nums">
                      {markOf.get(entry.athleteId) ?? entry.seasonBest ?? ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default withSuspension(EventPage);
