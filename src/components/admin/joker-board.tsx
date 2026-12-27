"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import type { JokerArtKind } from "@/components/game/joker-art";
import { JokerCard, MiniJokerCard } from "@/components/game/joker-card";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ChipStatus } from "@/components/ui/chip-status";
import { hitsOthers, movesPoints, winnerShare, type JokerStats } from "@/domain/joker-stats";
import { cn } from "@/lib/utils";

const text = messages.leagueJokers.adminBoard;
const cutText = messages.leagueJokers.adminCut;

/** A joker as the back-office shows it: its texts, its drawing and its figures of the season. */
export type JokerView = {
  joker: string;
  name: string;
  /** What it does, in one sentence; null for a kind this version of the app does not know. */
  effect: string | null;
  art: JokerArtKind | null;
  /** Its place in the catalogue, from 1, and the size of the catalogue. */
  number: number;
  total: number;
  stats: JokerStats;
  rare: boolean;
  /** The page of the joker. */
  href: string;
};

/** What a joker did to the points, or why there is nothing to say yet. */
function Outcome({ card }: { card: JokerView }) {
  const share = winnerShare(card.stats);
  if (card.rare) {
    return (
      <ChipStatus tone="gold" className="self-start whitespace-normal">
        {text.rare(card.stats.playedLeagues, card.stats.leagues)}
      </ChipStatus>
    );
  }
  if (card.stats.played === 0) return null;
  return (
    <span className="text-[13px] text-muted-foreground">
      {!movesPoints(card.joker)
        ? text.noPoints
        : share === null
          ? text.pointsToCome
          : text.winners(share)}
    </span>
  );
}

const FIGURE = "font-game text-[17px] font-bold text-foreground tabular-nums";

/** One joker of the grid (boards/1310 `Jokers`): the whole tile opens its page. */
function JokerTile({ card }: { card: JokerView }) {
  const { played, points, leagues } = card.stats;
  return (
    <Link
      href={card.href}
      className={cn(
        "flex h-full flex-col gap-2 rounded-card border bg-card p-2.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        card.rare ? "border-game-gold-stroke" : "border-border",
      )}
    >
      <span className="flex items-start gap-2">
        <MiniJokerCard art={card.art} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-game text-[15px] leading-none font-black uppercase">
            {card.name}
          </span>
          <span className="text-xs text-muted-foreground">{text.leagues(leagues)}</span>
        </span>
      </span>
      <span className="text-[13px] text-muted-foreground">
        {played === 0 ? (
          text.neverPlayed
        ) : (
          <>
            <span className={FIGURE}>{text.count(played)}</span> {text.playedWord(played)}
            {points !== null && (
              <>
                , <span className={FIGURE}>{text.points(points)}</span>{" "}
                {text.pointsUnit(points, hitsOthers(card.joker))}
              </>
            )}
          </>
        )}
      </span>
      <Outcome card={card} />
    </Link>
  );
}

/** A joker out of the cards to choose from, with what to do about it. */
function JokerRow({ card, children }: { card: JokerView; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-card border border-border bg-card p-3">
      <MiniJokerCard art={card.art} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-game text-lg leading-none font-black uppercase">{card.name}</span>
        <span className="text-[13px] leading-snug text-muted-foreground">
          {card.effect ?? text.unknown}
        </span>
      </span>
      {children}
    </li>
  );
}

/**
 * Back-office › Jokers, one game (#1312, boards/2214 `Activer1` to `Activer3`, grid of boards/1310
 * `Jokers`): the jokers to turn on, one at a time, then the ones to choose from with their figures.
 * Turning one on asks once, with what it changes; the notice then offers to undo it.
 */
export function JokerBoard({
  off,
  on,
  stopped = [],
  watch,
  setActive,
}: {
  off: readonly JokerView[];
  on: readonly JokerView[];
  /** The jokers stopped everywhere (#2378): put back from their page only. */
  stopped?: readonly JokerView[];
  /** The joker turned on last, still without figures: wait for them before the next one. */
  watch: string | null;
  setActive: (joker: string, active: boolean) => Promise<{ error?: ErrorCode }>;
}) {
  const [asked, setAsked] = useState<JokerView | null>(null);
  const [done, setDone] = useState<{ card: JokerView; undone: boolean } | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  const watched = on.find((card) => card.joker === watch);

  const change = (card: JokerView, active: boolean) =>
    start(async () => {
      setError(null);
      const result = await setActive(card.joker, active);
      if (result.error) {
        setError(result.error);
        return;
      }
      setAsked(null);
      setDone({ card, undone: !active });
    });
  const problem = error && (
    <p role="alert" className="text-sm font-semibold text-accent-text">
      {messages.errors[error]}
    </p>
  );

  if (off.length + on.length + stopped.length === 0) {
    return <p className="text-sm text-muted-foreground">{messages.leagueJokers.adminEmpty}</p>;
  }
  return (
    <div className="flex flex-col gap-5">
      {done && (
        <section className="flex flex-col gap-2.5 rounded-card border-2 border-game-gold-stroke bg-card p-3.5">
          <p role="status">
            {done.undone ? (
              text.undone(done.card.name)
            ) : (
              <>
                <b>{text.done(done.card.name)}</b> {text.told(done.card.stats.told)}
              </>
            )}
          </p>
          {!done.undone && (
            <button
              type="button"
              disabled={pending}
              onClick={() => change(done.card, false)}
              className={GAME_OUTLINE_BUTTON}
            >
              {pending ? text.undoing : text.undo}
            </button>
          )}
          {!asked && problem}
        </section>
      )}

      {stopped.length > 0 && (
        <section aria-labelledby="jokers-stopped" className="flex flex-col gap-2.5">
          <h2 id="jokers-stopped" className="font-game text-2xl leading-none font-black uppercase">
            {cutText.stoppedTitle(stopped.length)}
          </h2>
          <ul className="flex flex-col gap-2">
            {stopped.map((card) => (
              <JokerRow key={card.joker} card={card}>
                <Link
                  href={card.href}
                  aria-label={cutText.openNamed(card.name)}
                  className={cn(GAME_OUTLINE_BUTTON, "w-auto shrink-0")}
                >
                  {cutText.open}
                </Link>
              </JokerRow>
            ))}
          </ul>
        </section>
      )}

      {off.length > 0 && (
        <section aria-labelledby="jokers-off" className="flex flex-col gap-2.5">
          <h2 id="jokers-off" className="font-game text-2xl leading-none font-black uppercase">
            {text.offTitle(off.length)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {watched ? text.waitFor(watched.name) : text.oneAtATime}
          </p>
          <ul className="flex flex-col gap-2">
            {off.map((card) => (
              <JokerRow key={card.joker} card={card}>
                {card.effect && (
                  <button
                    type="button"
                    aria-label={text.activateNamed(card.name)}
                    disabled={pending}
                    onClick={() => {
                      setError(null);
                      setAsked(card);
                    }}
                    className={cn(GAME_OUTLINE_BUTTON, "w-auto shrink-0")}
                  >
                    {text.activate}
                  </button>
                )}
              </JokerRow>
            ))}
          </ul>
        </section>
      )}

      {on.length > 0 && (
        <section aria-labelledby="jokers-on" className="flex flex-col gap-2.5">
          <h2 id="jokers-on" className="font-game text-2xl leading-none font-black uppercase">
            {text.onTitle(on.length)}
          </h2>
          <ul className="grid grid-cols-2 gap-2.5">
            {on.map((card) => (
              <li key={card.joker}>
                <JokerTile card={card} />
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted-foreground">{text.legend}</p>
        </section>
      )}

      <BottomSheet
        game
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={asked ? text.ask(asked.name) : ""}
      >
        {asked && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3.5">
              <JokerCard
                name={asked.name}
                number={asked.number}
                total={asked.total}
                art={asked.art}
                className="w-24 shrink-0"
              />
              <p className="min-w-0 flex-1 text-sm text-game-ink-soft">{asked.effect}</p>
            </div>
            <ul className="flex list-disc flex-col gap-2 pl-5">
              <li>{text.joins}</li>
              {asked.stats.told > 0 && (
                <li>
                  <b>{text.leagueCount(asked.stats.told)}</b> {text.toldLeagues(asked.stats.told)}
                </li>
              )}
              {asked.stats.others > 0 && (
                <li>
                  <b>{text.leagueCount(asked.stats.others)}</b>{" "}
                  {text.otherLeagues(asked.stats.others)}
                </li>
              )}
            </ul>
            {problem}
            <button
              type="button"
              disabled={pending}
              onClick={() => change(asked, true)}
              className={GAME_ACTION_BUTTON}
            >
              {pending ? text.activating : text.activateNamed(asked.name)}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setAsked(null)}
              className={GAME_OUTLINE_BUTTON}
            >
              {text.notNow}
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

/** The three figures of a joker on its page (boards/1310 `Joker`). */
export function JokerFigures({ stats }: { stats: JokerStats }) {
  const share = winnerShare(stats);
  const figures = [
    { value: text.count(stats.played), label: text.playedWord(stats.played) },
    ...(movesPoints(stats.joker)
      ? [
          {
            value: stats.points === null ? text.noFigure : text.points(stats.points),
            label: text.average(hitsOthers(stats.joker)),
          },
          {
            value: share === null ? text.noFigure : text.percent(share),
            label: text.winnersWord,
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-3 gap-2">
        {figures.map(({ value, label }) => (
          <div
            key={label}
            className="flex min-w-0 flex-col-reverse justify-end rounded-card border border-border bg-card px-2.5 py-3"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd
              className={cn(
                "font-bold",
                value === text.noFigure
                  ? "text-sm leading-8"
                  : "font-game text-2xl leading-8 tabular-nums",
              )}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {!movesPoints(stats.joker) && (
        <p className="text-[13px] text-muted-foreground">{text.noPoints}</p>
      )}
    </div>
  );
}
