import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import {
  type ExpressPlayEvening,
  type ExpressRankingView,
  type ExpressTeam,
  expressEventsLeft,
  expressScoredTeam,
  getExpressPlay,
  getExpressRanking,
} from "@/application/manager-express-team";
import { LockLine } from "@/components/countdown/lock-line";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronLeft } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { Singlet } from "@/components/game/singlet";
import { TIME_ZONE } from "@/domain/competition";
import { createSupabaseExpressTeamRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getCurrentUser, getSessionClient } from "../../../session";
import { ExpressComposer } from "./composer";
import { EveningRanking, RANKING_PAGE } from "./evening-ranking";

const t = messages.managerExpressPlay;
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

export const metadata: Metadata = { title: t.title };

/**
 * A Manager express evening (#2040, boards/2039 views 1 to 5): the events and the prices, seen by
 * everyone; the player picks one athlete per event within the evening's credits and validates
 * (an account is asked then). Once validated, the team is shown ready, changeable until the lock.
 * Once locked (#2041, views 6 and 7): the points of each athlete and the ranking of the evening,
 * for signed-in players only (`?vue=ligues`: « Mes ligues », `?voir=`: more lines).
 */
export default async function ExpressEveningPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ changer?: string; equipe?: string; vue?: string; voir?: string }>;
}) {
  const [{ id }, { changer, equipe, vue, voir }, user] = await Promise.all([
    params,
    searchParams,
    getCurrentUser(),
  ]);
  const teams = createSupabaseExpressTeamRepository(await getSessionClient(), user?.userId ?? null);
  let play;
  try {
    play = await getExpressPlay({ teams }).execute(id, user !== null, new Date());
  } catch (error) {
    if (!(error instanceof UseCaseError)) throw error;
    if (error.code === "EXPRESS_NOT_FOUND") notFound();
    play = null;
  }
  const self = `/manager/express/${id}`;
  if (!play) {
    return <Unavailable retryHref={self} />;
  }
  const { evening, team, locked } = play;
  const showTeam = team !== null && changer === undefined;
  const leagues = vue === "ligues";
  let rankings: { all: ExpressRankingView; view: ExpressRankingView } | null = null;
  if (locked && user) {
    const ranking = (only: boolean) =>
      getExpressRanking({ teams }).execute({ id, userId: user.userId, leagues: only });
    try {
      const [all, view] = await Promise.all([ranking(false), leagues ? ranking(true) : null]);
      rankings = { all, view: view ?? all };
    } catch (error) {
      if (!(error instanceof UseCaseError)) throw error;
      return <Unavailable retryHref={self} />;
    }
  }
  const shown = Math.min(
    Math.max(Number.parseInt(voir ?? "", 10) || RANKING_PAGE, RANKING_PAGE),
    500,
  );

  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-4">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1 self-start text-game-ink-soft"
        >
          <ChevronLeft className="size-5" />
          {t.back}
        </Link>
      </div>
      {locked ? (
        <LockedEvening
          evening={evening}
          team={team}
          rankings={rankings}
          leagues={leagues}
          shown={shown}
          self={self}
        />
      ) : showTeam ? (
        <section className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-8">
          <header className="flex flex-col gap-1">
            <h1 className={`${PAGE_TITLE} text-[40px]`}>{t.ready}</h1>
            <p className="text-game-ink-soft">
              {t.readyHint} <LockLine lockAt={evening.lockAt} timeLeft game />
            </p>
          </header>
          <ul
            aria-label={t.teamLabel}
            className="divide-y divide-game-line overflow-hidden rounded-2xl bg-game-card"
          >
            {evening.events.map((event) => {
              const picked = team.picks.find((p) => p.eventId === event.eventId);
              const athlete = event.athletes.find((a) => a.athleteId === picked?.athleteId);
              if (!athlete) return null;
              return (
                <li key={event.eventId} className="flex items-center gap-3 px-4 py-3">
                  <Singlet country={athlete.countryCode} bib={athlete.countryCode} size={44} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-bold">
                      {athlete.name}
                      {athlete.withdrawn && (
                        <span className="ml-2 text-sm font-normal text-game-alert-text">
                          {t.withdrawn}
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-game-ink-soft">
                      {messages.events.name(event.discipline, event.gender)}
                    </span>
                  </div>
                  <span className="font-game text-2xl font-black tabular-nums">
                    {athlete.price}
                  </span>
                </li>
              );
            })}
          </ul>
          <p>
            {t.spent(team.spent)} {t.tiebreak}
          </p>
          <Link href={`${self}?changer=1`} className={GAME_OUTLINE_BUTTON}>
            {t.change}
          </Link>
        </section>
      ) : (
        <ExpressComposer
          evening={evening}
          signedIn={user !== null}
          initial={team?.picks ?? draftFrom(equipe, evening.events)}
          self={self}
        />
      )}
    </main>
  );
}

/** The evening could not be read: the error, with a retry. */
function Unavailable({ retryHref }: { retryHref: string }) {
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto w-full max-w-md px-4 py-6">
        <ErrorNotice retryHref={retryHref} message={messages.errors.EXPRESS_UNAVAILABLE} />
      </div>
    </main>
  );
}

/**
 * A locked evening: my points and what each athlete brings (a place, a withdrawal, or the start
 * time while the event is to come), then the ranking for a signed-in player.
 */
function LockedEvening({
  evening,
  team,
  rankings,
  leagues,
  shown,
  self,
}: {
  evening: ExpressPlayEvening;
  team: ExpressTeam | null;
  rankings: { all: ExpressRankingView; view: ExpressRankingView } | null;
  leagues: boolean;
  shown: number;
  self: string;
}) {
  const scored = team ? expressScoredTeam(evening, team) : [];
  const me = rankings?.all.me ?? null;
  const total = me?.points ?? scored.reduce((sum, s) => sum + s.points, 0);
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-8">
      {team ? (
        <header className="flex flex-col gap-1">
          <h1 className={`${PAGE_TITLE} text-[46px]`}>{t.points(total)}</h1>
          {me && rankings && (
            <p className="text-game-ink-soft">
              {t.summary(
                me.rank,
                rankings.all.lines.length,
                evening.city,
                expressEventsLeft(evening),
              )}
            </p>
          )}
        </header>
      ) : (
        <header className="flex flex-col gap-2">
          <h1 className={`${PAGE_TITLE} text-[46px]`}>{t.title}</h1>
          <p className="text-game-ink-soft">{t.lockedEmpty}</p>
        </header>
      )}
      {scored.length > 0 && (
        <ul
          aria-label={t.teamLabel}
          className="divide-y divide-game-line overflow-hidden rounded-2xl bg-game-card"
        >
          {scored.map(({ event, athlete, points }) => {
            const result = athlete.result;
            return (
              <li key={event.eventId} className="flex items-center gap-3 px-4 py-3">
                <Singlet country={athlete.countryCode} bib={athlete.countryCode} size={44} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">{athlete.name}</span>
                  <span className="text-sm text-game-ink-soft">
                    {messages.events.name(event.discipline, event.gender)}
                  </span>
                </div>
                {result ? (
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <span
                      aria-label={t.gainLabel(points)}
                      className={
                        points > 0
                          ? "rounded-full bg-game-win px-2.5 font-game text-xl font-black text-game-night tabular-nums"
                          : "font-game text-xl font-black tabular-nums"
                      }
                    >
                      {t.gain(points)}
                    </span>
                    <span className="text-sm text-game-ink-soft">
                      {result.status === "ok"
                        ? result.place === null
                          ? t.outOfTop
                          : t.place(result.place)
                        : t.outcome[result.status]}
                    </span>
                  </span>
                ) : (
                  <span className="shrink-0 text-game-ink-soft tabular-nums">
                    {hour.format(new Date(event.startsAt))}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rankings ? (
        <EveningRanking view={rankings.view} leagues={leagues} shown={shown} self={self} />
      ) : (
        <div className="flex flex-col gap-3">
          <p>{t.signInToSee}</p>
          <Link
            href={`/connexion?next=${encodeURIComponent(self)}`}
            className={GAME_OUTLINE_BUTTON}
          >
            {t.seeSignIn}
          </Link>
        </div>
      )}
    </section>
  );
}

/** The draft of a visitor who went to sign in (`?equipe=<athlete>,<athlete>`), kept on the way. */
function draftFrom(
  equipe: string | undefined,
  events: { eventId: string; athletes: { athleteId: string }[] }[],
) {
  const ids = new Set((equipe ?? "").split(",").slice(0, events.length));
  return events.flatMap((e) => {
    const athlete = e.athletes.find((a) => ids.has(a.athleteId));
    return athlete ? [{ eventId: e.eventId, athleteId: athlete.athleteId }] : [];
  });
}
