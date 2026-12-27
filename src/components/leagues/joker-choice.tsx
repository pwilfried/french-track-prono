"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { JokerArt, type JokerArtKind } from "@/components/game/joker-art";
import { JokerCard } from "@/components/game/joker-card";
import { Check } from "@/components/game/icons";
import { jokerArt, MANAGER_JOKER_DRAWING } from "@/components/game/joker-drawings";
import { cn } from "@/lib/utils";
import { DEFAULT_JOKER_VALUES, type JokerValues } from "@/domain/joker-values";
import {
  JOKER_SETS,
  JOKER_HAND_SIZE,
  excessCards,
  handAtFirst,
  jokerHandSize,
  jokerSetOf,
  missingCards,
  toggleJoker,
  type JokerSet,
} from "@/domain/league-joker-choice";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";
import { PROPOSED_MANAGER_JOKERS } from "@/domain/manager-joker-choice";
import { MANAGER_JOKERS, type ManagerJoker } from "@/domain/manager-jokers";

const text = messages.leagueJokers;
const GAME_TITLE = "font-game text-2xl leading-none font-black uppercase";
const SETS: JokerSet[] = ["classic", "chaos"];

/** The game whose cards are chosen: the predictions (#2043) or the Manager (#2212). */
export type JokerGameDeck = "predictions" | "manager";

/**
 * What the picker needs of a game: each card's name, sentence and drawing, the order of the
 * catalogue, and the hand chosen at first. The predictions offer two ready-made sets and fold the
 * cards (boards/2043 `PronosSimple`); the Manager proposes one selection and shows every card
 * (boards/2043/choix `Manager`).
 */
const DECKS: Record<
  JokerGameDeck,
  {
    name: (joker: string) => string;
    effect: (joker: string, values: JokerValues) => string;
    art: (joker: string) => JokerArtKind;
    order: readonly string[];
    initial: readonly string[];
    sets: boolean;
    until: string;
  }
> = {
  predictions: {
    name: (joker) => text.name[joker as PredictionJoker],
    effect: (joker, values) => text.effect(values)[joker as PredictionJoker],
    art: (joker) => jokerArt(joker as PredictionJoker),
    order: PREDICTION_JOKERS,
    initial: JOKER_SETS.classic,
    sets: true,
    until: text.choose.until,
  },
  manager: {
    name: (joker) => messages.managerJokers.name[joker as ManagerJoker],
    effect: (joker, values) => messages.managerJokers.sentence(values)[joker as ManagerJoker],
    art: (joker) => MANAGER_JOKER_DRAWING[joker as ManagerJoker],
    order: MANAGER_JOKERS,
    initial: PROPOSED_MANAGER_JOKERS,
    sets: false,
    until: messages.managerJokers.choose.until,
  },
};

const sameCards = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((joker) => b.includes(joker));

/** The cards of a hand on the red strip, numbered from 1 (boards/2043 `Main`). */
function JokerHandStrip({
  jokers,
  game,
  label = text.choose.hand,
}: {
  jokers: readonly string[];
  game: JokerGameDeck;
  label?: string;
}) {
  const deck = DECKS[game];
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
            name={deck.name(joker)}
            number={i + 1}
            total={jokers.length}
            art={deck.art(joker)}
            frozen
            className="min-w-0 flex-1"
          />
        </li>
      ))}
    </ul>
  );
}

/** One card with its effect in a sentence: the list of a league's jokers, read only or to tick. */
function JokerRow({
  joker,
  game,
  values,
  fresh = false,
}: {
  joker: string;
  game: JokerGameDeck;
  values: JokerValues;
  fresh?: boolean;
}) {
  const deck = DECKS[game];
  return (
    <>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-game-cream">
        <JokerArt kind={deck.art(joker)} className="size-8" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <b className="text-[15px] leading-tight break-words">{deck.name(joker)}</b>
          {fresh && (
            <span className="rounded-full bg-game-gold px-2 py-0.5 text-[11px] leading-none font-extrabold text-game-night uppercase">
              {text.choose.fresh}
            </span>
          )}
        </span>
        <span className="text-[13px] leading-snug break-words text-game-ink-soft">
          {deck.effect(joker, values)}
        </span>
      </span>
    </>
  );
}

/** The jokers of a league, each with its effect: before joining, for the members, a public league. */
export function LeagueJokerList({
  jokers,
  game = "predictions",
  values = DEFAULT_JOKER_VALUES,
}: {
  jokers: readonly string[];
  game?: JokerGameDeck;
  /** The values in force (#1311, #2377). */
  values?: JokerValues;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {jokers.map((joker) => (
        <li key={joker} className="flex items-center gap-3">
          <JokerRow joker={joker} game={game} values={values} />
        </li>
      ))}
    </ul>
  );
}

/**
 * « Les jokers de la ligue » (#2043, boards/2043 `PronosSimple`, `Main`, `PronosPlein`): the two
 * ready-made sets, the 5 cards chosen, then the 9 cards folded until « Voir et changer les cartes ».
 * The Manager (#2212, boards/2043/choix `Manager`, `ManagerClair`) proposes one selection and shows
 * its 8 cards, with « Remettre la sélection proposée » once changed. A sixth card is refused on the
 * card itself. With 5 active jokers or fewer, they are all chosen at first, the only hand possible
 * (#2549); with none, it says so. Sends one `joker` field per card chosen; tells the form how many
 * are missing. A public league shows its fixed cards only. A joker the admin turned on recently says « Nouveau »;
 * it is never chosen by itself.
 */
export function JokerChoicePicker({
  available,
  game = "predictions",
  initial,
  isPublic = false,
  publicJokers = [],
  onMissingChange,
  note,
  fresh = [],
  values = DEFAULT_JOKER_VALUES,
}: {
  /** The jokers the admin turned on, in the order of the catalogue. */
  available: readonly string[];
  /** The cards of the predictions (default) or of the Manager. */
  game?: JokerGameDeck;
  /** Among them, the ones turned on recently: « Nouveau » (#2043). */
  fresh?: readonly string[];
  /** The cards chosen at first: « Classique » or the Manager's selection, or the league's. */
  initial?: readonly string[];
  isPublic?: boolean;
  /** The fixed jokers of a public league. */
  publicJokers?: readonly string[];
  /** How many cards are missing, and how many too many (a league made before v0.65 has 9). */
  onMissingChange?: (missing: number, excess: number) => void;
  /** The line under the cards. */
  note?: string;
  /** The values in force (#1311, #2377). */
  values?: JokerValues;
}) {
  const deck = DECKS[game];
  const [chosen, setChosen] = useState<readonly string[]>(() =>
    handAtFirst(initial ?? deck.initial, available),
  );
  // Unfolded when there is something to do: a card too many, or one to pick (#2378).
  const [open, setOpen] = useState(
    () => !deck.sets || excessCards(chosen) > 0 || missingCards(chosen, available) > 0,
  );
  const [refused, setRefused] = useState<string | null>(null);
  const hand = deck.order.filter((j) => chosen.includes(j));
  const set = jokerSetOf(chosen);
  const proposed = handAtFirst(deck.initial, available);
  const size = jokerHandSize(available);
  const offered = (name: JokerSet) => JOKER_SETS[name].every((j) => available.includes(j));

  const choose = (next: readonly string[]) => {
    setChosen(next);
    setRefused(null);
    onMissingChange?.(missingCards(next, available), excessCards(next));
  };
  const toggle = (joker: string) => {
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
          <JokerHandStrip jokers={publicJokers} game={game} />
          <LeagueJokerList jokers={publicJokers} game={game} values={values} />
          <p className="text-[13px] leading-snug text-game-ink-soft">{text.choose.leagueOnly}</p>
        </>
      ) : size === 0 ? (
        <p className="text-sm leading-snug text-game-ink-soft">{text.choose.none}</p>
      ) : (
        <>
          <p className="text-sm leading-snug text-game-ink-soft">{text.choose.text(size)}</p>
          {deck.sets && SETS.some(offered) && (
            <div role="group" aria-label={text.choose.sets} className="grid grid-cols-2 gap-2">
              {SETS.map((name) => {
                const cards = JOKER_SETS[name];
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={set === name}
                    disabled={!offered(name)}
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
          )}
          {hand.length > 0 && <JokerHandStrip jokers={hand} game={game} />}
          {hand.map((joker) => (
            <input key={joker} type="hidden" name="joker" value={joker} />
          ))}
          {deck.sets && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls="joker-cards"
              onClick={() => setOpen(!open)}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-game-edge-strong bg-transparent px-4 text-base font-extrabold text-game-ink focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
            >
              {open ? text.choose.close : text.choose.open}
            </button>
          )}
          <div id="joker-cards" hidden={!open} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p role="status" aria-live="polite" className="text-sm font-bold">
                {excessCards(chosen) > 0
                  ? text.choose.excess(excessCards(chosen))
                  : text.choose.count(chosen.length, size)}
              </p>
              {!deck.sets && proposed.length > 0 && !sameCards(chosen, proposed) && (
                <button
                  type="button"
                  onClick={() => choose(proposed)}
                  className="min-h-11 text-sm font-bold underline underline-offset-2 focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none"
                >
                  {messages.managerJokers.choose.reset}
                </button>
              )}
            </div>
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
                      <JokerRow
                        joker={joker}
                        game={game}
                        values={values}
                        fresh={fresh.includes(joker)}
                      />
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
          <p className="text-[13px] leading-snug text-game-ink-soft">{note ?? deck.until}</p>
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
