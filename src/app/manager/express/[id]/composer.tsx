"use client";

import Link from "next/link";
import { useState } from "react";

import { type ExpressPlayEvening, expressOffer } from "@/application/manager-express-team";
import { messages } from "@/app/messages.fr";
import { LockLine } from "@/components/countdown/lock-line";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { TIME_ZONE } from "@/domain/competition";
import { type ExpressPick, expressMissing, expressSpent } from "@/domain/manager-express-team";
import { cn } from "@/lib/utils";
import { useSafeActionState } from "@/lib/use-safe-action-state";

import { saveExpressTeamAction, type ExpressTeamState } from "../actions";

const t = messages.managerExpressPlay;
const hour = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIME_ZONE,
});

/**
 * The team of a Manager express evening as the player builds it (#2040, boards/2039 views 1 to 4):
 * one athlete per event, touched in its list; the credits left and the track gauge stay at the
 * bottom of the screen with the button. A visitor composes too, and signs in to validate: the
 * draft goes with them in the address. The database checks everything again.
 */
export function ExpressComposer({
  evening,
  signedIn,
  initial,
  self,
}: {
  evening: ExpressPlayEvening;
  signedIn: boolean;
  initial: ExpressPick[];
  self: string;
}) {
  const [state, form, pending] = useSafeActionState<ExpressTeamState>(saveExpressTeamAction, {});
  const [picks, setPicks] = useState<ExpressPick[]>(initial);
  const offer = expressOffer(evening);
  const spent = expressSpent(offer, picks);
  const missing = expressMissing(offer, picks);
  const over = spent - evening.budget;
  const withdrawn = evening.events.flatMap((e) =>
    e.athletes
      .filter((a) => a.withdrawn && picks.some((p) => p.athleteId === a.athleteId))
      .map((a) => ({ athlete: a, event: messages.events.name(e.discipline, e.gender) })),
  );
  const ready = missing === 0 && over <= 0 && withdrawn.length === 0;

  const toggle = (eventId: string, athleteId: string) =>
    setPicks((all) => {
      const others = all.filter((p) => p.eventId !== eventId);
      const same = all.some((p) => p.eventId === eventId && p.athleteId === athleteId);
      return same ? others : [...others, { eventId, athleteId }];
    });

  const label =
    over > 0 ? t.tooExpensive : missing > 0 ? t.more(missing) : pending ? t.validating : t.validate;
  const draft = `${self}?equipe=${picks.map((p) => p.athleteId).join(",")}`;

  return (
    <>
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-6">
        <header className="flex flex-col gap-1">
          <h1 className={`${PAGE_TITLE} text-[46px]`}>{t.title}</h1>
          <p>{t.intro(evening.competitionName, evening.events.length, evening.budget)}</p>
          <p className="text-game-ink-soft">
            <LockLine lockAt={evening.lockAt} timeLeft game />, {t.lockHint}
          </p>
        </header>
        {withdrawn.map(({ athlete, event }) => (
          <p
            key={athlete.athleteId}
            role="alert"
            className="rounded-2xl border-2 border-game-alert-text p-4"
          >
            <strong>{t.withdrawnNotice(athlete.name)}</strong> {t.withdrawnHint(event)}
          </p>
        ))}
        {evening.events.map((event) => {
          const name = messages.events.name(event.discipline, event.gender);
          return (
            <section key={event.eventId} aria-label={name} className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-game text-2xl leading-none font-black uppercase">{name}</h2>
                <span className="text-sm text-game-ink-soft">
                  {event.cancelled
                    ? t.cancelledMeta
                    : t.eventMeta(hour.format(new Date(event.startsAt)))}
                </span>
              </div>
              <ul className="divide-y divide-game-line overflow-hidden rounded-2xl bg-game-card">
                {event.athletes.map((a) => {
                  const chosen = picks.some(
                    (p) => p.eventId === event.eventId && p.athleteId === a.athleteId,
                  );
                  return (
                    <li key={a.athleteId}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        aria-label={t.pick(a.name, a.price)}
                        disabled={a.withdrawn && !chosen}
                        onClick={() => toggle(event.eventId, a.athleteId)}
                        className={cn(
                          "flex min-h-14 w-full items-center gap-3 px-4 text-left focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none focus-visible:ring-inset",
                          chosen && "bg-game-gold text-game-bib-ink",
                          a.withdrawn && "text-game-ink-muted",
                        )}
                      >
                        <span className="w-9 shrink-0 text-sm font-bold">{a.countryCode}</span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className={cn("truncate font-bold", a.withdrawn && "line-through")}>
                            {a.name}
                          </span>
                          {(a.withdrawn || a.seasonBest) && (
                            <span className="truncate text-sm">
                              {a.withdrawn
                                ? t.withdrawn
                                : messages.picker.seasonBest(a.seasonBest!)}
                            </span>
                          )}
                        </span>
                        <span className="w-8 shrink-0 text-right font-game text-2xl font-black tabular-nums">
                          {a.price}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {/* Above the bottom navigation of the phone (fixed, 3.5 rem), at the very bottom on desktop. */}
      <div className="sticky bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-30 mt-auto border-t border-game-line bg-game-nav md:bottom-0">
        <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-4 py-3">
          <p className="flex items-baseline justify-between gap-2" aria-live="polite">
            <span className={cn(over > 0 && "text-game-alert-text")}>
              {over > 0 ? t.over(over) : t.left(evening.budget - spent)}
            </span>
            <span>
              <span
                className={cn(
                  "font-game text-3xl font-black tabular-nums",
                  over > 0 && "text-game-alert-text",
                )}
              >
                {spent}
              </span>{" "}
              {t.of(evening.budget)}
            </span>
          </p>
          <Gauge
            prices={evening.events.flatMap((e) =>
              picks
                .filter((p) => p.eventId === e.eventId)
                .flatMap((p) => e.athletes.filter((a) => a.athleteId === p.athleteId))
                .map((a) => a.price),
            )}
            budget={evening.budget}
          />
          {state.error && (
            <p role="alert" className="text-sm font-bold text-game-alert-text">
              {messages.errors[state.error]}
            </p>
          )}
          {ready && !signedIn ? (
            <Link
              href={`/connexion?next=${encodeURIComponent(draft)}`}
              className={cn(GAME_ACTION_BUTTON, "font-game uppercase")}
            >
              {t.signIn}
            </Link>
          ) : (
            <form {...form}>
              <input type="hidden" name="id" value={evening.id} />
              <input type="hidden" name="picks" value={JSON.stringify(picks)} />
              <button
                type="submit"
                disabled={!ready || pending}
                className={cn(GAME_ACTION_BUTTON, "font-game uppercase")}
              >
                {label}
              </button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * The track gauge (boards/2039): one stretch per athlete picked, the finish line at the evening's
 * credits; over them, the stretches run past it in the alert colour. Decorative: the line above
 * says the same.
 */
function Gauge({ prices, budget }: { prices: number[]; budget: number }) {
  const spent = prices.reduce((a, b) => a + b, 0);
  const length = Math.max(spent, budget);
  const over = spent > budget;
  return (
    <div aria-hidden className="relative flex h-8 overflow-hidden bg-game-tartan">
      {prices.map((price, i) => (
        <span
          key={i}
          style={{ width: `${(price * 100) / length}%` }}
          className={cn(
            "flex items-center justify-center border-r-2 border-game-alert-text font-game font-black text-game-bib-ink",
            over ? "bg-game-alert" : i % 2 === 0 ? "bg-game-lane" : "bg-game-gold",
          )}
        >
          {price}
        </span>
      ))}
      <span
        style={{ left: `calc(${(budget * 100) / length}% - 8px)` }}
        className="absolute inset-y-0 w-2 bg-[repeating-conic-gradient(var(--game-finish)_0_25%,var(--game-lane)_0_50%)] bg-[length:8px_8px]"
      />
    </div>
  );
}
