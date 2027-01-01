import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { UseCaseError } from "@/application/errors";
import { listEvents } from "@/application/list-events";
import { getMyNationalTeam, inFinals } from "@/application/national-team";
import { getMyPentathlon } from "@/application/pentathlon";
import { getMyRankingPlace, type MyRankingPlace } from "@/application/ranking-page";
import { TrackCountdown } from "@/components/countdown/track-countdown";
import { EventCard, type MyEventState } from "@/components/events/event-card";
import { VenueChip } from "@/components/events/venue-chip";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronLeft, ChevronRight } from "@/components/game/icons";
import { rankingHref } from "@/components/leaderboard/ranking-href";
import { myPredictionsHref } from "@/components/my-predictions/href";
import { NationalTeamCard } from "@/components/national-team/national-team-card";
import { PentathlonCard } from "@/components/pentathlon/pentathlon-card";
import { competitionPhase, countdownTarget, lastFinished } from "@/domain/competition-page";
import { announcementResult } from "@/domain/national-selection";
import { nationalTeamScore } from "@/domain/national-team-finals";
import type { EventSummary } from "@/domain/event";
import { groupEventsByDay, openEvents } from "@/domain/event-list";
import { missingAnswers } from "@/domain/pentathlon-answer";
import {
  createSupabaseNationalTeamRepository,
  createSupabasePentathlonRepository,
  createSupabaseRankingPageRepository,
} from "@/infra";

import { findCompetition } from "../../competition";
import { loadFamilies, loadMyEventStates, predictedIds } from "../../event-cards";
import { messages } from "../../messages.fr";
import { readOr } from "../../read-or";
import { getCurrentUser, getSessionClient } from "../../session";
import { publicEventReader } from "../../public-data";
import { WhatIsIt } from "../../epreuves/[slug]/what-is-it";

const text = messages.competitionPage;

async function loadEvents(competitionSlug: string): Promise<EventSummary[]> {
  try {
    const events = publicEventReader();
    return await listEvents({ events }).execute({ competitionSlug });
  } catch (error) {
    if (error instanceof UseCaseError) return [];
    throw error;
  }
}

/**
 * The signed-in player's place in the ranking of this competition and their predictions, read on
 * the server with their own session (never a shared cache); null when they cannot be read.
 */
async function loadPlayer(
  userId: string,
  competitionSlug: string,
): Promise<{ place: MyRankingPlace | null; mine: Map<string, MyEventState> } | null> {
  try {
    const [place, mine] = await Promise.all([
      getMyRankingPlace({
        pages: createSupabaseRankingPageRepository(await getSessionClient()),
      }).execute({ competitionSlugs: [competitionSlug] }),
      loadMyEventStates(userId, competitionSlug),
    ]);
    return { place, mine };
  } catch (error) {
    if (error instanceof UseCaseError) return null;
    throw error;
  }
}

/**
 * The card of the pentathlon (#1833) once it is open; after its lock, for a player who answered.
 * Null without one, or when it cannot be read: the page keeps its other blocks.
 */
async function loadPentathlonCard(slug: string, now: Date): Promise<ReactNode> {
  const mine = await readOr(
    "pentathlon card",
    getMyPentathlon({
      pentathlons: createSupabasePentathlonRepository(await getSessionClient()),
    }).execute({ competitionSlug: slug, now }),
    null,
  );
  if (!mine) return null;
  const answered = mine.questions.length - missingAnswers(mine.questions.map((q) => q.answer));
  if (mine.locked && answered === 0) return null;
  return (
    <PentathlonCard
      key="pentathlon"
      href={`/competitions/${slug}/pentathlon`}
      answered={answered}
      locked={mine.locked}
      over={mine.rankedAt !== null}
      when={text.when(mine.lockAt, now)}
    />
  );
}

/**
 * The card of « Ma sélection » (#2098) once it is open; after its lock, for a player who picked.
 * Null without one, or when it cannot be read.
 */
async function loadNationalTeamCard(slug: string, now: Date): Promise<ReactNode> {
  const mine = await readOr(
    "national team card",
    getMyNationalTeam({
      nationalTeams: createSupabaseNationalTeamRepository(await getSessionClient()),
    }).execute({ competitionSlug: slug, now }),
    null,
  );
  if (!mine || (mine.locked && mine.picks.length === 0)) return null;
  const selected = mine.announcement?.selected ?? [];
  return (
    <NationalTeamCard
      key="national-team"
      href={`/competitions/${slug}/selection`}
      picked={mine.picks.length}
      size={mine.teamSize}
      locked={mine.locked}
      when={text.when(mine.lockAt, now)}
      result={mine.announcement && announcementResult(mine.picks, selected)}
      score={
        inFinals(mine)
          ? { points: nationalTeamScore({ ...mine, selected }), over: mine.over }
          : null
      }
    />
  );
}

/** A list of events by day, the day over each group, so events over several days show theirs. */
function EventDays({
  events,
  render,
}: {
  events: EventSummary[];
  render: (event: EventSummary) => ReactNode;
}) {
  return groupEventsByDay(events).map(({ day, events: ofDay }) => (
    <div key={day} className="flex flex-col gap-2">
      <p className="text-sm text-game-ink-soft first-letter:uppercase">
        {text.day(ofDay[0]!.startsAt)}
      </p>
      <ul className="flex flex-col gap-2">{ofDay.map(render)}</ul>
    </div>
  ));
}

/**
 * « Pour tout le championnat » (#2103): the cards of the games played over the whole competition,
 * Ma sélection (#2098, it closes first) then the pentathlon (#1833), once they are open or over.
 * Without a card, neither cards nor title.
 */
function ChampionshipGames({ cards }: { cards: ReactNode[] }) {
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="championship" className="flex flex-col gap-3">
      <h2 id="championship" className="font-game text-2xl leading-none font-black uppercase">
        {text.championship}
      </h2>
      {cards}
    </section>
  );
}

/**
 * A competition in the game direction (#2103): its state, the big countdown to the first open
 * event the player has not predicted, the next events and their place in this competition; once
 * over, their place and points first, then the last events with their points.
 */
export default async function CompetitionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const now = new Date();
  const [competition, events, user, families] = await Promise.all([
    findCompetition(slug),
    loadEvents(slug),
    getCurrentUser(),
    loadFamilies(),
  ]);
  if (!competition) notFound();
  // A visitor: nothing of a player is read.
  const [player, ...games] = user
    ? await Promise.all([
        loadPlayer(user.userId, slug),
        loadNationalTeamCard(slug, now),
        loadPentathlonCard(slug, now),
      ])
    : [null];
  const mine = player?.mine;
  const phase = competitionPhase(events, now);
  const target = countdownTarget(events, predictedIds(mine), now);
  const started = events.some((e) => Date.parse(e.startsAt) <= now.getTime());
  const status =
    phase === "over" ? text.status.over : started ? text.status.current : text.status.upcoming;
  const rankingLink = rankingHref("general", { competition: slug });
  const scored = events.some((e) => e.status === "finished");
  const place = scored ? (player?.place ?? null) : null;
  // Over: the head of a player who played; one who played nothing sees the results alone.
  const overHead = phase === "over" && place && mine && mine.size > 0 ? place : null;
  const listed = phase === "over" ? lastFinished(events, 3) : openEvents(events, now, 3);

  let primary: ReactNode = null;
  if (!user)
    primary = (
      <>
        <Link
          href={`/connexion?next=${encodeURIComponent(`/competitions/${slug}`)}`}
          className={`${GAME_ACTION_BUTTON} font-game uppercase`}
        >
          {text.play}
        </Link>
        <p className="text-center text-sm text-game-ink-soft">{text.pitch}</p>
      </>
    );
  else if (overHead)
    primary = (
      <Link href={rankingLink} className={`${GAME_ACTION_BUTTON} font-game uppercase`}>
        {text.seeRanking}
      </Link>
    );
  else if (target)
    primary = (
      <Link
        href={target.allPosed ? myPredictionsHref("placed") : `/epreuves/${target.event.slug}`}
        className={`${GAME_ACTION_BUTTON} font-game uppercase`}
      >
        {target.allPosed ? text.myPredictions : text.compose}
      </Link>
    );

  return (
    <main id="main" className="game-surface flex flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-3 md:max-w-2xl">
        <section aria-labelledby="competition-name" className="flex flex-col gap-1">
          <Link
            href="/competitions"
            aria-label={text.backLabel}
            className="-ml-1 inline-flex min-h-11 items-center gap-1 self-start text-sm font-bold text-game-ink-soft"
          >
            <ChevronLeft className="size-[18px]" strokeWidth={2.4} />
            {text.back}
          </Link>
          <p
            className={
              started && phase !== "over"
                ? "text-sm font-bold text-game-alert-text"
                : "text-sm font-bold text-game-ink-soft"
            }
          >
            {status}
          </p>
          <h1
            id="competition-name"
            className="font-game text-[44px] leading-[0.92] font-black break-words uppercase"
          >
            {competition.name}
          </h1>
          <p className="flex flex-wrap items-center gap-2 text-game-ink-soft">
            {competition.place}
            <VenueChip venue={competition.venue} />
          </p>
        </section>

        {phase === "noProgram" && (
          <div className="flex flex-col gap-1 rounded-2xl bg-game-card p-4 ring-1 ring-game-edge">
            <p className="font-game text-2xl leading-none font-black uppercase">{text.noProgram}</p>
            <p className="text-sm text-game-ink-soft">{text.noProgramHint}</p>
          </div>
        )}

        {target && (
          <TrackCountdown
            lockAt={target.event.lockAt}
            allPosed={target.allPosed}
            line={text.lockLine(
              messages.events.name(target.event.discipline, target.event.gender),
              text.when(target.event.lockAt, now),
            )}
          />
        )}

        {overHead && (
          <div
            data-testid="my-competition-result"
            className="-mx-4 flex items-center gap-4 bg-game-tartan px-4 py-4 text-white"
          >
            <span className="font-game text-6xl leading-none font-black">
              {text.rank(overHead.rank)}
            </span>
            <span className="min-w-0">
              <span className="block font-game text-2xl leading-none font-black uppercase">
                {text.overPoints(overHead.points)}
              </span>
              <span className="block text-sm">{text.overDetail(overHead.players, mine!.size)}</span>
            </span>
          </div>
        )}

        {phase !== "noProgram" && (
          <div className="flex flex-col gap-3">
            {primary}
            <Link href={`/competitions?competition=${slug}`} className={GAME_OUTLINE_BUTTON}>
              {text.seeAll(events.length)}
            </Link>
          </div>
        )}

        <ChampionshipGames cards={games.filter(Boolean)} />

        {listed.length > 0 && (
          <section aria-labelledby="listed-events" className="flex flex-col gap-2">
            <h2 id="listed-events" className="font-game text-2xl leading-none font-black uppercase">
              {phase === "over" ? text.lastEvents : text.nextEvents}
            </h2>
            <EventDays
              events={listed}
              render={(event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  family={families.get(event.discipline)}
                  now={now}
                  whatIsIt={
                    event.status === "finished" ? undefined : (
                      <WhatIsIt event={event} family={families.get(event.discipline)} />
                    )
                  }
                  mine={mine ? (mine.get(event.id) ?? { predicted: false }) : undefined}
                />
              )}
            />
          </section>
        )}

        {player && phase === "open" && (
          <Link
            href={rankingLink}
            className="flex min-h-16 items-center gap-4 rounded-2xl bg-game-card p-4 ring-1 ring-game-edge"
          >
            <span className="shrink-0 font-game text-4xl leading-none font-black text-game-gold-text">
              {place ? text.rank(place.rank) : text.noPoints}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{place ? text.myRank : text.notRanked}</span>
              <span className="block text-sm text-game-ink-soft">
                {place ? text.rankDetail(place.points, place.players) : text.notRankedHint}
              </span>
            </span>
            <ChevronRight className="size-5 shrink-0" />
          </Link>
        )}
      </div>
    </main>
  );
}
