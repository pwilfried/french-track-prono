"use client";

import { useEffect, useRef, useState } from "react";

import { messages } from "@/app/messages.fr";
import { SafeForm } from "@/components/account/safe-form";
import { SubmitButton } from "@/components/account/submit-button";
import { Bars, ChevronLeft, Cup, Globe, Runner } from "@/components/game/icons";
import { JokerArt } from "@/components/game/joker-art";
import { cn } from "@/lib/utils";

const text = messages.welcomeTour;
const jokers = messages.leagueJokers;
const TOTAL = 5;
/** A horizontal move of at least this many pixels changes the card. */
const SWIPE = 50;

const primary =
  "min-h-14 w-full rounded-2xl bg-game-action px-6 text-base font-extrabold text-white shadow-[0_5px_0_var(--game-action-shadow)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold";
const outline =
  "inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl border-2 border-game-edge-strong bg-transparent px-6 text-base font-extrabold text-game-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold";
const link =
  "h-auto min-h-11 w-auto rounded-none bg-transparent px-2 py-0 text-sm font-bold text-game-ink underline underline-offset-4 hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold";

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
    <SafeForm action={exit} className="contents">
      <input type="hidden" name="to" value={to} />
      <SubmitButton pendingLabel={text.leaving} className={className} ariaLabel={ariaLabel}>
        {children}
      </SubmitButton>
    </SafeForm>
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
      className="flex flex-1 touch-pan-y flex-col overflow-hidden bg-game-page text-game-ink outline-none"
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <ol className="flex items-center gap-1">
              {Array.from({ length: TOTAL }, (_, i) => (
                <li
                  key={i}
                  aria-current={i === index ? "step" : undefined}
                  className={cn(
                    "h-1.5 rounded-full transition-all motion-reduce:transition-none",
                    i === index ? "w-[22px]" : "w-2",
                    i <= index ? "bg-game-pick" : "bg-game-edge",
                  )}
                >
                  <span className="sr-only">
                    {text.stepLabel(i + 1, TOTAL)}
                    {i < index ? ` (${text.seen})` : ""}
                  </span>
                </li>
              ))}
            </ol>
            <span aria-hidden="true" className="text-[13px] text-game-ink-soft">
              {text.stepLabel(index + 1, TOTAL)}
            </span>
          </div>
          <Exit
            exit={exit}
            to={skipTo}
            ariaLabel={text.skipLabel}
            className={cn(link, "shrink-0 no-underline text-game-ink-soft")}
          >
            {text.skip}
          </Exit>
        </div>

        <div aria-live="polite" className="flex flex-1 flex-col">
          <Card index={index} exit={exit} />
        </div>
        <p className="sr-only">{text.swipeHint}</p>

        <div className="flex flex-col gap-2.5 px-4 pb-6 pt-3">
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
              <p className="text-center text-xs text-game-ink-soft">{text.replayLater}</p>
              <Exit exit={exit} to="/profil/idee?depuis=%2F" className={cn(link, "self-center")}>
                {messages.suggestions.tourEntry}
              </Exit>
            </>
          ) : null}
          <nav aria-label={text.navLabel} className="flex gap-2.5">
            {index > 0 && (
              <button
                type="button"
                onClick={() => go(index - 1)}
                aria-label={text.previous}
                className="inline-flex size-14 shrink-0 items-center justify-center rounded-2xl border-2 border-game-edge-strong text-xl text-game-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-game-gold"
              >
                <ChevronLeft className="size-5" strokeWidth={2.4} />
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

const MEDAL = {
  1: "bg-game-medal-gold text-game-night",
  2: "bg-game-medal-silver text-game-night",
  3: "bg-game-medal-bronze text-white",
} as const;
const MEDAL_TOP = {
  1: "border-game-medal-gold",
  2: "border-game-medal-silver",
  3: "border-game-medal-bronze",
} as const;

/** The title and the text under the drawing of a card. */
function Copy({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 px-5 pt-3">
      <h2 className="break-words font-game text-[40px] font-black uppercase leading-[0.95]">
        {title}
      </h2>
      <div className="flex flex-col gap-2 break-words text-base leading-normal text-game-ink-soft">
        {children}
      </div>
    </div>
  );
}

/** The drawing on top of a card: the same height on all five, so the titles line up. */
function Stage({
  children,
  className,
  decorative = false,
}: {
  children: React.ReactNode;
  className?: string;
  /** A drawing only: hidden from screen readers (the text under it says the same). */
  decorative?: boolean;
}) {
  return (
    <div
      aria-hidden={decorative || undefined}
      className={cn("relative flex h-[300px] shrink-0 items-center justify-center", className)}
    >
      {children}
    </div>
  );
}

/** The line icon of each row of the last card, in its tile. */
const ROW_ICONS = [
  { tone: "bg-game-gold text-game-night", icon: <Bars className="size-[22px]" /> },
  { tone: "bg-game-medal-gold text-game-night", icon: <Cup className="size-[22px]" /> },
  { tone: "bg-game-action text-white", icon: <Runner className="size-[22px]" /> },
] as const;

const ROW = "flex items-center gap-3 rounded-2xl bg-game-card p-3 ring-1 ring-game-line";

function Card({ index, exit }: { index: number; exit: WelcomeTourProps["exit"] }) {
  switch (index) {
    case 0:
      return (
        <>
          <Stage decorative className="my-3 h-[260px] bg-game-tartan">
            {/* Lane lines of the tartan, then a podium 2-1-3. */}
            <span className="absolute inset-0 bg-[repeating-linear-gradient(180deg,transparent_0_46px,rgb(255_255_255/0.5)_46px_48px)]" />
            <div className="relative grid grid-cols-3 items-end gap-2">
              {([2, 1, 3] as const).map((place) => (
                <span
                  key={place}
                  className={cn(
                    "flex w-24 items-center justify-center rounded-t-md border-t-[6px] bg-white font-game font-black text-game-night",
                    MEDAL_TOP[place],
                    place === 1 ? "h-36 text-6xl" : place === 2 ? "h-28 text-5xl" : "h-20 text-4xl",
                  )}
                >
                  {place}
                </span>
              ))}
            </div>
          </Stage>
          <Copy title={text.principle.title}>
            <p>{text.principle.text}</p>
          </Copy>
        </>
      );
    case 1:
      return (
        <>
          <Stage decorative>
            <div className="flex w-[320px] max-w-full flex-col gap-2 rounded-[20px] bg-game-card p-3.5 ring-1 ring-game-line">
              <div className="flex items-center gap-2.5">
                <b className="font-game text-xl font-extrabold tabular-nums">{text.predict.time}</b>
                <span className="min-w-0 flex-1 font-extrabold">{text.predict.event}</span>
                <span className="shrink-0 text-xs font-bold text-game-alert-text">
                  {text.predict.lock}
                </span>
              </div>
              {([1, 2, 3] as const).map((place) => (
                <p
                  key={place}
                  className="flex items-center gap-2.5 rounded-xl bg-game-picked p-2.5 ring-2 ring-game-pick"
                >
                  <span
                    className={cn(
                      "flex size-[30px] shrink-0 items-center justify-center rounded-full font-game text-lg font-black",
                      MEDAL[place],
                    )}
                  >
                    {place}
                  </span>
                  {text.predict.lane(place + 3)}
                </p>
              ))}
            </div>
          </Stage>
          <Copy title={text.predict.title}>
            <p>{text.predict.text}</p>
          </Copy>
        </>
      );
    case 2:
      return (
        <>
          <Stage className="flex-col gap-[18px]">
            <div className="w-[250px] -rotate-3 overflow-hidden rounded-[14px] bg-white text-game-bib-ink shadow-[0_0_0_1px_var(--game-bib-line),0_8px_0_rgb(0_0_0/0.2)]">
              <div className="bg-game-action text-center text-[11px] font-extrabold leading-5 text-white">
                {text.leagues.codeLabel}
              </div>
              <div className="pb-2 pt-1 text-center font-game text-[54px] font-black leading-[1.2] tracking-[5px]">
                {text.leagues.code}
              </div>
            </div>
            <div className="flex w-[300px] max-w-full gap-2.5 rounded-2xl bg-game-card p-3 ring-1 ring-game-line">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-game-gold text-game-night">
                <Globe className="size-5" strokeWidth={2.2} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5 text-[13px]">
                <b className="text-sm">{text.leagues.publicTitle}</b>
                <span className="text-game-ink-soft">{text.leagues.publicText}</span>
              </span>
            </div>
          </Stage>
          <Copy title={text.leagues.title}>
            <p>{text.leagues.text}</p>
          </Copy>
        </>
      );
    case 3:
      return (
        <>
          <Stage decorative>
            <div className="relative h-[220px] w-[300px]">
              {FAN.map(({ joker, art, style }) => (
                <span
                  key={joker}
                  className={cn(
                    "absolute w-[110px] overflow-hidden rounded-xl bg-game-cream text-game-night shadow-[0_0_0_1px_var(--game-edge-strong),0_6px_0_rgb(0_0_0/0.18)]",
                    style,
                  )}
                >
                  <span className="block bg-game-action text-center text-[11px] font-extrabold leading-5 text-white">
                    {messages.game.jokerBanner}
                  </span>
                  <span className="flex justify-center px-0 pb-1 pt-2.5">
                    <JokerArt kind={art} className="size-14" />
                  </span>
                  <span className="block pb-2.5 text-center font-game text-lg font-black uppercase">
                    {jokers.name[joker]}
                  </span>
                </span>
              ))}
            </div>
          </Stage>
          <Copy title={text.jokers.title}>
            <p>
              {text.jokers.text} {text.jokers.more}
            </p>
          </Copy>
        </>
      );
    default:
      return (
        <>
          <Stage className="h-auto flex-col items-stretch gap-2 px-4 py-4">
            {text.climb.rows.map((row, i) => (
              <div key={row.title} className={ROW}>
                <span
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-xl",
                    ROW_ICONS[i].tone,
                  )}
                >
                  {ROW_ICONS[i].icon}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b>{row.title}</b>
                  <span className="text-[13px] text-game-ink-soft">{row.text}</span>
                </span>
              </div>
            ))}
          </Stage>
          <div className="flex justify-end px-4">
            <Exit
              exit={exit}
              to="/manager?tutoriel=1"
              ariaLabel={text.climb.managerTutorialLabel}
              className={link}
            >
              {text.climb.managerTutorial}
            </Exit>
          </div>
          <Copy title={text.climb.title}>
            <p>{text.climb.text}</p>
          </Copy>
        </>
      );
  }
}

/** The fan of three joker cards of card 4: Espion, Double and Filet, with their drawings. */
const FAN = [
  { joker: "spy", art: "binoculars", style: "left-2.5 top-[30px] -rotate-12" },
  { joker: "double", art: "batons", style: "left-[95px] top-0 z-[2]" },
  { joker: "safety_net", art: "mat", style: "left-[180px] top-[30px] rotate-12" },
] as const;
