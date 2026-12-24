import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { UseCaseError } from "@/application/errors";
import { getExpressPlay } from "@/application/manager-express-team";
import { LockLine } from "@/components/countdown/lock-line";
import { ErrorNotice } from "@/components/error-notice";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronLeft } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { Singlet } from "@/components/game/singlet";
import { createSupabaseExpressTeamRepository } from "@/infra";

import { messages } from "../../../messages.fr";
import { getCurrentUser, getSessionClient } from "../../../session";
import { ExpressComposer } from "./composer";

const t = messages.managerExpressPlay;

export const metadata: Metadata = { title: t.title };

/**
 * A Manager express evening (#2040, boards/2039 views 1 to 5): the events and the prices, seen by
 * everyone; the player picks one athlete per event within the evening's credits and validates
 * (an account is asked then). Once validated, the team is shown ready, changeable until the lock.
 */
export default async function ExpressEveningPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ changer?: string; equipe?: string }>;
}) {
  const [{ id }, { changer, equipe }, user] = await Promise.all([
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
    return (
      <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
        <div className="mx-auto w-full max-w-md px-4 py-6">
          <ErrorNotice retryHref={self} message={messages.errors.EXPRESS_UNAVAILABLE} />
        </div>
      </main>
    );
  }
  const { evening, team, locked } = play;
  const showTeam = team !== null && (locked || changer === undefined);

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
      {showTeam ? (
        <section className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-8">
          <header className="flex flex-col gap-1">
            <h1 className={`${PAGE_TITLE} text-[40px]`}>{t.ready}</h1>
            <p className="text-game-ink-soft">
              {locked ? (
                t.locked
              ) : (
                <>
                  {t.readyHint} <LockLine lockAt={evening.lockAt} timeLeft game />
                </>
              )}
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
          {!locked && (
            <Link href={`${self}?changer=1`} className={GAME_OUTLINE_BUTTON}>
              {t.change}
            </Link>
          )}
        </section>
      ) : locked ? (
        <section className="mx-auto flex w-full max-w-md flex-col gap-2 px-4 pb-8">
          <h1 className={`${PAGE_TITLE} text-[46px]`}>{t.title}</h1>
          <p className="text-game-ink-soft">{t.lockedEmpty}</p>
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
