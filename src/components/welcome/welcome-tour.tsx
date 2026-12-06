"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { cn } from "@/lib/utils";

const text = messages.welcomeTour;
const jokers = messages.leagueJokers;
const TOTAL = 5;
/** A horizontal move of at least this many pixels changes the card. */
const SWIPE = 50;

const primary =
  "min-h-14 w-full rounded-full bg-primary px-6 text-base font-bold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary";
const outline =
  "inline-flex min-h-14 w-full items-center justify-center rounded-full border border-white/35 bg-transparent px-6 text-base font-bold text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary";

export type WelcomeTourProps = {
  /** The next final to predict; null when none is coming (« Rejoindre une ligue » leads then). */
  firstPredictionHref: string | null;
  /** Where « Passer » leads: the page the player came for, else the home. */
  skipTo: string;
  /** Marks the tour as seen, then opens the `to` field of the form (a server action). */
  exit: (data: FormData) => void | Promise<void>;
  /** The card shown first, from 0 (stories). */
  initialStep?: number;
};

/** A way out of the tour: a form, so the tour is marked as seen before the page changes. */
function Exit({
  exit,
  to,
  children,
  className,
  ariaLabel,
}: {
  exit: WelcomeTourProps["exit"];
  to: string;
  children: React.ReactNode;
  className: string;
  ariaLabel?: string;
}) {
  return (
    <form action={exit} className="contents">
      <input type="hidden" name="to" value={to} />
      <SubmitButton pendingLabel={text.leaving} className={className} ariaLabel={ariaLabel}>
        {children}
      </SubmitButton>
    </form>
  );
}

/**
 * The welcome tour (#1340): five cards on the night blue, right after the profile is created, to
 * show a newcomer the game and its biggest features. « Passer » on each card; a swipe or the arrow
 * keys move between them; the last one leads to the first prediction or to the leagues.
 */
export function WelcomeTour({
  firstPredictionHref,
  skipTo,
  exit,
  initialStep = 0,
}: WelcomeTourProps) {
  const [index, setIndex] = useState(initialStep);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const section = useRef<HTMLElement>(null);
  // Focused at once, so that the arrow keys move between the cards without a first tab.
  useEffect(() => section.current?.focus({ preventScroll: true }), []);
  const go = (to: number) => setIndex(Math.min(Math.max(to, 0), TOTAL - 1));
  const last = index === TOTAL - 1;

  return (
    <section
      ref={section}
      aria-label={text.label}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") go(index + 1);
        if (event.key === "ArrowLeft") go(index - 1);
      }}
      // A swipe, with a finger (or a mouse): the page still scrolls up and down (touch-pan-y).
      onPointerDown={(event) => {
        swipe.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerCancel={() => {
        swipe.current = null;
      }}
      onPointerUp={(event) => {
        const start = swipe.current;
        swipe.current = null;
        if (!start) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
        go(dx < 0 ? index + 1 : index - 1);
      }}
      className="relative isolate flex flex-1 touch-pan-y flex-col overflow-hidden bg-nuit px-4 pb-8 pt-3 text-white outline-none"
    >
      <TrackBackground />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5">
        <div className="flex items-center justify-between gap-2">
          <ol className="flex items-center gap-1.5">
            {Array.from({ length: TOTAL }, (_, i) => (
              <li
                key={i}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "h-2 rounded-full transition-all motion-reduce:transition-none",
                  i === index ? "w-6" : "w-2",
                  i <= index ? "bg-secondary" : "bg-white/30",
                )}
              >
                <span className="sr-only">
                  {text.stepLabel(i + 1, TOTAL)}
                  {i < index ? ` (${text.seen})` : ""}
                </span>
              </li>
            ))}
          </ol>
          <Exit
            exit={exit}
            to={skipTo}
            ariaLabel={text.skipLabel}
            className="h-auto min-h-11 w-auto rounded-none bg-transparent px-2 py-0 text-sm font-bold text-[#d9e4f5] underline underline-offset-4 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
          >
            {text.skip}
          </Exit>
        </div>

        <div aria-live="polite" className="flex flex-col gap-4">
          <Card index={index} exit={exit} />
        </div>
        <p className="sr-only">{text.swipeHint}</p>

        <div className="mt-auto flex flex-col gap-3 pt-2">
          {last ? (
            <>
              {firstPredictionHref && (
                <Exit exit={exit} to={firstPredictionHref} className={primary}>
                  {text.firstPrediction}
                </Exit>
              )}
              <Exit exit={exit} to="/ligues" className={firstPredictionHref ? outline : primary}>
                {text.joinLeague}
              </Exit>
              <p className="text-center text-sm text-[#cfdcf0]">{text.replayLater}</p>
              <Exit
                exit={exit}
                to="/profil/idee?depuis=%2F"
                className="h-auto min-h-11 w-auto self-center rounded-none bg-transparent px-2 py-0 text-sm font-bold text-secondary underline underline-offset-4 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
              >
                {messages.suggestions.tourEntry}
              </Exit>
            </>
          ) : null}
          <nav aria-label={text.navLabel} className="flex gap-2">
            {index > 0 && (
              <button
                type="button"
                onClick={() => go(index - 1)}
                aria-label={text.previous}
                className="inline-flex size-14 shrink-0 items-center justify-center rounded-2xl border border-white/35 text-xl font-bold hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
              >
                <span aria-hidden="true">←</span>
              </button>
            )}
            {!last && (
              <button
                type="button"
                onClick={() => go(index + 1)}
                className={cn(primary, "inline-flex flex-1 items-center justify-center")}
              >
                {text.next}
              </button>
            )}
          </nav>
        </div>
      </div>
    </section>
  );
}

/** Thin track lines behind the cards: decoration only. */
function TrackBackground() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 size-full opacity-[0.14]"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      stroke="white"
      strokeWidth="1.5"
    >
      {[0, 1, 2, 3, 4, 5].map((lane) => (
        <rect
          key={lane}
          x={-120 + lane * 18}
          y={140 + lane * 18}
          width={630 - lane * 36}
          height={640 - lane * 36}
          rx={320 - lane * 18}
        />
      ))}
    </svg>
  );
}

function Heading({ emoji, title, children }: { emoji: string; title: string; children?: string }) {
  return (
    <>
      <span aria-hidden="true" className="text-[64px] leading-none">
        {emoji}
      </span>
      <h2 className="break-words font-display text-[38px] font-extrabold uppercase leading-[0.95]">
        {title}
      </h2>
      {children && (
        <p className="break-words text-[17px] leading-snug text-[#cfdcf0]">{children}</p>
      )}
    </>
  );
}

const MEDALS = {
  1: "from-(--medal-gold-from) to-(--medal-gold-to) text-(--medal-gold-ink)",
  2: "from-(--medal-silver-from) to-(--medal-silver-to) text-(--medal-silver-ink)",
  3: "from-(--medal-bronze-from) to-(--medal-bronze-to) text-(--medal-bronze-ink)",
} as const;

function Card({ index, exit }: { index: number; exit: WelcomeTourProps["exit"] }) {
  switch (index) {
    case 0:
      return (
        <>
          <Heading {...text.principle}>{text.principle.text}</Heading>
          {/* A podium 2-1-3 in silver, gold and bronze. */}
          <div aria-hidden="true" className="flex items-end justify-center gap-2 pt-2">
            {([2, 1, 3] as const).map((place) => (
              <span
                key={place}
                className={cn(
                  "flex w-20 items-start justify-center rounded-t-xl bg-gradient-to-b pt-2 font-mono text-2xl font-extrabold tabular-nums",
                  MEDALS[place],
                  place === 1 ? "h-28" : place === 2 ? "h-20" : "h-14",
                )}
              >
                {place}
              </span>
            ))}
          </div>
        </>
      );
    case 1:
      return (
        <>
          <Heading {...text.predict} />
          {/* An event card in its light colours, whatever the theme. */}
          <div
            aria-hidden="true"
            className="flex flex-col gap-2 rounded-card bg-[#f8f8f8] p-3 text-[#052b5c]"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 font-bold">
                <span className="font-mono tabular-nums">{text.predict.time}</span>
                {" · "}
                {text.predict.event}
              </p>
              <span className="shrink-0 rounded-full bg-[#fbe3e1] px-2 py-0.5 text-xs font-bold text-[#7a1a10]">
                {text.predict.lock}
              </span>
            </div>
            {text.predict.medals.map((medal, i) => (
              <p
                key={medal}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold",
                  ["bg-[#fbeec6]", "bg-[#e6e8eb]", "bg-[#f3dccb]"][i],
                )}
              >
                <span>{medal}</span>
                {text.predict.lane(4 + i)}
              </p>
            ))}
          </div>
          <p className="break-words text-[17px] leading-snug text-[#cfdcf0]">{text.predict.text}</p>
        </>
      );
    case 2:
      return (
        <>
          <Heading {...text.leagues}>{text.leagues.text}</Heading>
          <div className="flex items-center justify-between gap-3 rounded-card border border-white/20 bg-white/5 px-4 py-3">
            <span className="text-sm font-semibold text-[#cfdcf0]">{text.leagues.codeLabel}</span>
            <span className="font-mono text-xl font-bold tracking-widest">{text.leagues.code}</span>
          </div>
          <div className="rounded-card border border-white/20 bg-white/5 px-4 py-3">
            <p className="font-bold">{text.leagues.publicTitle}</p>
            <p className="text-sm text-[#cfdcf0]">{text.leagues.publicText}</p>
          </div>
        </>
      );
    case 3:
      return (
        <>
          <Heading {...text.jokers}>{text.jokers.text}</Heading>
          <div className="grid grid-cols-2 gap-3 py-1">
            {(["double", "spy"] as const).map((joker) => (
              <div
                key={joker}
                className={cn(
                  "flex flex-col gap-1 rounded-card p-3 shadow-md",
                  joker === "double"
                    ? "-rotate-3 bg-secondary text-[#052b5c]"
                    : "rotate-3 bg-white text-[#052b5c]",
                )}
              >
                <span aria-hidden="true" className="text-3xl">
                  {jokers.emoji[joker]}
                </span>
                <p className="font-display text-lg font-extrabold">{jokers.name[joker]}</p>
                <p className="break-words text-xs leading-snug">{jokers.explain[joker]}</p>
              </div>
            ))}
          </div>
          <p className="text-[17px] leading-snug text-[#cfdcf0]">{text.jokers.more}</p>
        </>
      );
    default:
      return (
        <>
          <Heading {...text.climb} />
          <ul className="flex flex-col gap-2">
            {text.climb.rows.map((row, i) => (
              <li
                key={row.title}
                className="flex items-center gap-3 rounded-card border border-white/20 bg-white/5 px-4 py-3"
              >
                <span aria-hidden="true" className="text-2xl">
                  {row.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{row.title}</span>
                  <span className="block text-sm text-[#cfdcf0]">{row.text}</span>
                </span>
                {i === text.climb.rows.length - 1 && (
                  <Exit
                    exit={exit}
                    to="/manager?tutoriel=1"
                    ariaLabel={text.climb.managerTutorialLabel}
                    className="h-auto min-h-11 w-auto shrink-0 rounded-none bg-transparent px-1 py-0 text-sm font-bold text-secondary underline underline-offset-4 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary"
                  >
                    {text.climb.managerTutorial}
                  </Exit>
                )}
              </li>
            ))}
          </ul>
        </>
      );
  }
}
