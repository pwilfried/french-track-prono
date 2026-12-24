"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { JokerArt } from "@/components/game/joker-art";
import { JokerCard } from "@/components/game/joker-card";
import { Check } from "@/components/game/icons";
import { cn } from "@/lib/utils";
import {
  JOKER_SETS,
  JOKER_HAND_SIZE,
  excessCards,
  inCatalogueOrder,
  jokerSetOf,
  missingCards,
  toggleJoker,
  type JokerSet,
} from "@/domain/league-joker-choice";
import type { PredictionJoker } from "@/domain/league-jokers";

import { jokerArt } from "./league-joker-grid";

const text = messages.leagueJokers;
const GAME_TITLE = "font-game text-2xl leading-none font-black uppercase";
const SETS: JokerSet[] = ["classic", "chaos"];

/** The cards of a hand on the red strip, numbered from 1 (boards/2043 `Main`). */
function JokerHandStrip({
  jokers,
  label = text.choose.hand,
}: {
  jokers: readonly PredictionJoker[];
  label?: string;
}) {
  return (
    <ul
      aria-label={label}
      className="grid gap-1.5 rounded-2xl bg-game-action p-2"
      style={{
        gridTemplateColumns: `repeat(${Math.min(Math.max(jokers.length, 1), JOKER_HAND_SIZE)}, minmax(0, 1fr))`,
      }}
    >
      {jokers.map((joker, i) => (
        <li key={joker} className="flex min-w-0">
          <JokerCard
            name={text.name[joker]}
            number={i + 1}
            total={jokers.length}
            art={jokerArt(joker)}
            frozen
            className="min-w-0 flex-1"
          />
        </li>
      ))}
    </ul>
  );
}

/** One card with its effect in a sentence: the list of a league's jokers, read only or to tick. */
function JokerRow({ joker, fresh = false }: { joker: PredictionJoker; fresh?: boolean }) {
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-game-cream">
        <JokerArt kind={jokerArt(joker)} className="size-8" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <b className="text-[15px] leading-tight break-words">{text.name[joker]}</b>
          {fresh && (
            <span className="rounded-full bg-game-gold px-2 py-0.5 text-[11px] leading-none font-extrabold text-game-night uppercase">
              {text.choose.fresh}
            </span>
          )}
        </span>
        <span className="text-[13px] leading-snug break-words text-game-ink-soft">
          {text.effect[joker]}
        </span>
      </span>
    </>
  );
}

/** The jokers of a league, each with its effect: before joining, for the members, a public league. */
export function LeagueJokerList({ jokers }: { jokers: readonly PredictionJoker[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {jokers.map((joker) => (
        <li key={joker} className="flex items-center gap-3">
          <JokerRow joker={joker} />
        </li>
      ))}
    </ul>
  );
}

/**
 * « Les jokers de la ligue » (#2043, boards/2043 `PronosSimple`, `Main`, `PronosPlein`): the two
 * ready-made sets, the 5 cards chosen, then the 9 cards folded until « Voir et changer les cartes ».
 * A sixth card is refused on the card itself. Sends one `joker` field per card chosen; tells the
 * form how many are missing. A public league shows its 4 fixed cards only. A joker the admin turned
 * on recently says « Nouveau »; it is never chosen by itself.
 */
export function JokerChoicePicker({
  available,
  initial = JOKER_SETS.classic,
  isPublic = false,
  publicJokers = [],
  onMissingChange,
  note = text.choose.until,
  fresh = [],
}: {
  /** The jokers the admin turned on, in the order of the catalogue. */
  available: readonly PredictionJoker[];
  /** Among them, the ones turned on recently: « Nouveau » (#2043). */
  fresh?: readonly PredictionJoker[];
  /** The cards chosen at first: « Classique », or the league's when they are changed. */
  initial?: readonly PredictionJoker[];
  isPublic?: boolean;
  /** The 4 fixed jokers of a public league. */
  publicJokers?: readonly PredictionJoker[];
  /** How many cards are missing, and how many too many (a league made before v0.65 has 9). */
  onMissingChange?: (missing: number, excess: number) => void;
  /** The line under the cards. */
  note?: string;
}) {
  const [chosen, setChosen] = useState<readonly PredictionJoker[]>(() =>
    initial.filter((j) => available.includes(j)),
  );
  const [open, setOpen] = useState(() => excessCards(chosen) > 0);
  const [refused, setRefused] = useState<PredictionJoker | null>(null);
  const hand = inCatalogueOrder(chosen);
  const set = jokerSetOf(chosen);

  const choose = (next: readonly PredictionJoker[]) => {
    setChosen(next);
    setRefused(null);
    onMissingChange?.(missingCards(next), excessCards(next));
  };
  const toggle = (joker: PredictionJoker) => {
    const next = toggleJoker(chosen, joker);
    if (next.refused) {
      setRefused(joker);
      return;
    }
    choose(next.jokers);
  };

  return (
    <section aria-labelledby="league-jokers" className="flex flex-col gap-3">
      <h2 id="league-jokers" className={GAME_TITLE}>
        {text.createTitle}
      </h2>
      {isPublic ? (
        <>
          <p className="text-sm leading-snug text-game-ink-soft">{text.choose.publicText}</p>
          <JokerHandStrip jokers={publicJokers} />
          <LeagueJokerList jokers={publicJokers} />
          <p className="text-[13px] leading-snug text-game-ink-soft">{text.choose.leagueOnly}</p>
        </>
      ) : (
        <>
          <p className="text-sm leading-snug text-game-ink-soft">{text.choose.text}</p>
          <div role="group" aria-label={text.choose.sets} className="grid grid-cols-2 gap-2">
            {SETS.map((name) => {
              const cards = JOKER_SETS[name];
              const offered = cards.every((j) => available.includes(j));
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={set === name}
                  disabled={!offered}
                  onClick={() => choose(cards)}
                  className={cn(
                    "relative flex min-h-[72px] flex-col items-start justify-center gap-0.5 rounded-2xl bg-game-card p-3 text-left ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-50",
                    set === name && "ring-[3px] ring-game-gold-stroke",
                  )}
                >
                  <span className="font-game text-lg leading-none font-black uppercase">
                    {text.choose.setName[name]}
                  </span>
                  <span className="text-[13px] leading-snug text-game-ink-soft">
                    {text.choose.setHint[name]}
                  </span>
                  {set === name && (
                    <span className="absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-game-gold text-game-night">
                      <Check className="size-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {hand.length > 0 && <JokerHandStrip jokers={hand} />}
          {hand.map((joker) => (
            <input key={joker} type="hidden" name="joker" value={joker} />
          ))}
          <button
            type="button"
            aria-expanded={open}
            aria-controls="joker-cards"
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-game-edge-strong bg-transparent px-4 text-base font-extrabold text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
          >
            {open ? text.choose.close : text.choose.open}
          </button>
          <div id="joker-cards" hidden={!open} className="flex flex-col gap-2">
            <p role="status" aria-live="polite" className="text-sm font-bold">
              {excessCards(chosen) > 0
                ? text.choose.excess(excessCards(chosen))
                : text.choose.count(chosen.length)}
            </p>
            <ul className="flex flex-col gap-2">
              {available.map((joker) => {
                const on = chosen.includes(joker);
                return (
                  <li key={joker} className="flex flex-col gap-1">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      aria-describedby={refused === joker ? "joker-full" : undefined}
                      onClick={() => toggle(joker)}
                      className={cn(
                        "flex min-h-14 w-full items-center gap-3 rounded-2xl bg-game-card p-2.5 ring-1 ring-game-edge focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
                        on && "bg-game-gold/15 ring-2 ring-game-gold-stroke",
                      )}
                    >
                      <JokerRow joker={joker} fresh={fresh.includes(joker)} />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                          on
                            ? "border-game-gold bg-game-gold text-game-night"
                            : "border-game-edge-strong",
                        )}
                      >
                        {on && <Check className="size-4" />}
                      </span>
                    </button>
                    {refused === joker && (
                      <p
                        id="joker-full"
                        role="alert"
                        className="px-2 text-[13px] font-semibold text-game-alert-text"
                      >
                        {text.choose.full}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <p className="text-[13px] leading-snug text-game-ink-soft">{note}</p>
        </>
      )}
    </section>
  );
}

/**
 * For the creator of a league not started yet (#2043): the admin turned a joker on. It never
 * joins the league by itself; the link opens « Changer les jokers », where saving hides this.
 */
export function JokerOffer({ href, names }: { href: string; names: readonly string[] }) {
  return (
    <section
      aria-labelledby="joker-offer"
      className="flex flex-col gap-2 rounded-3xl border-2 border-game-gold bg-game-card p-4 text-game-ink"
    >
      <h2 id="joker-offer" className="text-base leading-snug font-extrabold break-words">
        {text.offer.title([...names])}
      </h2>
      <p className="text-sm leading-snug text-game-ink-soft">{text.offer.text}</p>
      <Link href={href} className={GAME_OUTLINE_BUTTON}>
        {text.offer.link}
      </Link>
    </section>
  );
}
