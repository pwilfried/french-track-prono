"use client";

import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { JokerArt, type JokerArtKind } from "@/components/game/joker-art";
import { JokerCard } from "@/components/game/joker-card";
import { cn } from "@/lib/utils";

const text = messages.jokerHand;

/** One card of a hand: a joker, with its name and its drawing. */
export type HandCard = {
  id: string;
  /** Kept for the hands still drawn with emojis; the game cards use `art`. */
  emoji?: string;
  name: string;
  /** The drawing of the card; none yet for some jokers: the card keeps its banner and its name. */
  art?: JokerArtKind | null;
  /** Not playable here: played already, or away from home. Hatched, with its own label. */
  off?: { emoji?: string; label: string };
  /** A card new in the game, never played: a red « NEW » tag on its corner (#1247). */
  isNew?: boolean;
};

/**
 * A hand of joker cards (#1121, game direction #1613): cream cards with the red « n/5 » banner and
 * the drawing of an object. Touch a free card to put it down, touch it again to take it back. A
 * card played already is hatched and disabled. While a choice is sent, every card waits; a refusal
 * shows under the hand.
 */
export function JokerHand({
  cards,
  placed,
  onPlace,
  pending = false,
  frozen = false,
  error,
  explain,
  children,
  columns = 5,
}: {
  cards: HandCard[];
  /** Cards per row: 5 for the predictions, 4 for the eight Manager cards (#1249). */
  columns?: 4 | 5;
  /** The id of the card put down, if any. */
  placed: string | null;
  /** Puts a card down, or takes it back (null). */
  onPlace: (id: string | null) => void;
  /** A choice is being sent: nothing can be touched. */
  pending?: boolean;
  /** Nothing changes any more (locked, or a card that never comes back). */
  frozen?: boolean;
  error?: ErrorCode | null;
  /** What the card put down does. */
  explain?: ReactNode;
  /** Under the explanation: what the card put down still needs (its target). */
  children?: ReactNode;
}) {
  const inHand = cards.filter((c) => !c.off && c.id !== placed).length;
  const down = cards.find((c) => c.id === placed);
  return (
    <div className="flex flex-col gap-2" aria-busy={pending || undefined}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-bold">{text.title}</span>
        <span className="text-game-ink-soft">{text.count(inHand)}</span>
      </div>
      <ul
        className={cn(
          "grid gap-1.5 pt-2",
          columns === 4
            ? "grid-cols-[repeat(4,minmax(0,1fr))]"
            : "grid-cols-[repeat(5,minmax(0,1fr))]",
        )}
      >
        {cards.map((card, index) => {
          const isDown = card.id === placed;
          return (
            <li key={card.id} className="relative flex">
              {card.isNew && !card.off && !isDown && (
                <span className="pointer-events-none absolute -top-1.5 -right-1 z-10 rounded-full bg-game-action px-1.5 py-0.5 text-[10px] leading-none font-extrabold text-white shadow">
                  {text.isNew}
                </span>
              )}
              <JokerCard
                name={card.name}
                number={index + 1}
                total={cards.length}
                art={card.art ?? null}
                selected={isDown}
                off={card.off?.label ?? null}
                pending={pending}
                frozen={frozen}
                onSelect={() => onPlace(isDown ? null : card.id)}
                className="min-w-0 flex-1"
              />
            </li>
          );
        })}
      </ul>
      {down ? (
        <div className="flex gap-3 rounded-2xl bg-game-inset p-3 ring-2 ring-game-gold-stroke">
          {down.art && (
            <JokerArt kind={down.art} className="size-10 shrink-0 rounded-md bg-game-cream p-1" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p className="font-extrabold break-words">{text.placed(down.name)}</p>
            {explain && <p className="text-sm">{explain}</p>}
            {children}
          </div>
        </div>
      ) : (
        !frozen && <p className="text-sm text-game-ink-soft">{text.hintGame}</p>
      )}
      {pending && (
        <p role="status" className="text-sm text-game-ink-soft">
          {text.sending}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[error]}
        </p>
      )}
    </div>
  );
}
