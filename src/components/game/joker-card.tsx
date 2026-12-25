import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import { cn } from "@/lib/utils";

import { JokerArt, type JokerArtKind } from "./joker-art";

const text = messages.game;

/**
 * A joker card (#1456, game direction): cream like a playing card, the red « Joker n/5 » banner on
 * top, the drawing of an athletics object, the joker's name. Touching it selects it (lifted, gold
 * ring); a card played already is hatched and cannot be touched. While a choice is sent the card
 * waits; a refusal shows under it. The card is as tall as its content: a long name makes
 * it taller, never cut, and the cards of a row share the tallest height;
 * below 60 px (a hand of five on 320 px) the banner keeps « n/5 » only and the name gets smaller
 * until its longest word fits: a word is never cut in the middle.
 */
export function JokerCard({
  name,
  number,
  total,
  art = null,
  selected = false,
  played = false,
  off = null,
  pending = false,
  frozen = false,
  loading = false,
  error = null,
  onSelect,
  className = "",
}: {
  name: string;
  /** Its place in the hand, from 1, and the size of the hand: « Joker 2/5 ». */
  number: number;
  total: number;
  /** No drawing yet for this joker: the card keeps its banner and its name. */
  art?: JokerArtKind | null;
  selected?: boolean;
  played?: boolean;
  /** Not playable here (away from home, played from another page): hatched, with this label. */
  off?: string | null;
  /** A choice is being sent: the card cannot be touched. */
  pending?: boolean;
  /** Nothing changes any more (locked): the card stays as it is, not touchable, not hatched. */
  frozen?: boolean;
  /** The hand is on its way: a blank cream card that pulses. */
  loading?: boolean;
  error?: ErrorCode | null;
  /** Without it the card is only shown, not a button. */
  onSelect?: () => void;
  className?: string;
}) {
  if (loading) {
    return (
      <div
        role="img"
        aria-label={text.jokerLoading}
        aria-busy="true"
        className={cn(
          "aspect-[2/3] w-full animate-pulse rounded-[10px] bg-game-cream/60 motion-reduce:animate-none",
          className,
        )}
      />
    );
  }
  const hatched = played || off !== null;
  const face = (
    <>
      <span className="flex h-[22px] shrink-0 items-center justify-center gap-1 rounded-t-[10px] bg-game-action px-1 font-game text-[12px] font-extrabold whitespace-nowrap text-white tabular-nums @min-[60px]:justify-between @min-[60px]:px-1.5 @min-[60px]:text-[13px]">
        <span className="hidden @min-[60px]:inline">{text.jokerBanner}</span>
        <span>{text.jokerCount(number, total)}</span>
      </span>
      <span className="flex flex-auto shrink-0 items-center justify-center px-1.5 py-2">
        {art ? (
          <JokerArt kind={art} className="aspect-square w-full max-w-14" />
        ) : (
          <span className="aspect-square w-full max-w-14" />
        )}
      </span>
      <span className="px-0.5 pb-2 text-center font-game text-[min(11px,15cqw)] leading-tight font-extrabold uppercase [overflow-wrap:normal] @min-[60px]:px-1.5 @min-[60px]:text-[13px]">
        {name}
      </span>
      {hatched && (
        <span className="pb-2 text-center text-[11px] font-semibold">
          {off ?? text.jokerPlayed}
        </span>
      )}
    </>
  );
  const card = cn(
    "@container flex w-full flex-1 flex-col rounded-[10px] text-game-night shadow-[0_2px_6px_rgb(0_0_0/0.3)] ring-1 ring-game-edge dark:ring-0",
    hatched
      ? "bg-[repeating-linear-gradient(135deg,var(--game-cream)_0_5px,var(--game-ink-soft)_5px_10px)] opacity-70"
      : "bg-game-cream",
    selected &&
      "-translate-y-1.5 -rotate-2 shadow-[0_12px_24px_rgb(0_0_0/0.45),0_0_0_3px_var(--game-gold),0_0_0_5px_var(--game-night)]",
    "transition-[translate,rotate,box-shadow] duration-200 motion-reduce:transition-none",
  );
  return (
    <div className={cn("flex flex-col gap-1", className)} aria-busy={pending || undefined}>
      {onSelect ? (
        <button
          type="button"
          aria-pressed={selected}
          aria-label={text.jokerLabel(name, number, total)}
          disabled={hatched || pending || frozen}
          onClick={onSelect}
          className={cn(
            card,
            "min-h-11 text-left focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none",
            pending && "cursor-default opacity-70",
            frozen && "cursor-default",
          )}
        >
          {face}
        </button>
      ) : (
        <div role="group" aria-label={text.jokerLabel(name, number, total)} className={card}>
          {face}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs font-semibold text-game-alert">
          {messages.errors[error]}
        </p>
      )}
    </div>
  );
}

/**
 * The card in small (#1312), next to the joker's name written beside it: the red banner and the
 * drawing only, so it is hidden from screen readers.
 */
export function MiniJokerCard({ art }: { art: JokerArtKind | null }) {
  return (
    <span
      aria-hidden="true"
      className="flex w-11 shrink-0 flex-col overflow-hidden rounded-lg bg-game-cream text-game-night ring-1 ring-game-edge dark:ring-0"
    >
      <span className="h-2.5 bg-game-action" />
      <span className="flex min-h-11 items-center justify-center py-1.5">
        {art && <JokerArt kind={art} className="size-8" />}
      </span>
    </span>
  );
}
