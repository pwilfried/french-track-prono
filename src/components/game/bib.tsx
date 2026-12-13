import { messages } from "@/app/messages.fr";
import type { BibColor } from "@/domain/bib";
import { cn } from "@/lib/utils";

const text = messages.game;

export type BibTone = "plain" | "gold" | "me";
export type BibSize = "sm" | "md" | "lg";

/** The colour a player chose: it paints the top band of the bib only, the paper stays white. */
export const BIB_BAND: Record<BibColor, string> = {
  blue: "bg-game-bib-blue",
  red: "bg-game-action",
  gold: "bg-game-gold",
  green: "bg-game-win",
  white: "bg-white ring-1 ring-inset ring-game-bib-ink/25",
  night: "bg-game-night",
};

/** The paper of the bib: white with the red strip at the bottom, gold for the leaders, night for me. */
const TONE: Record<BibTone, string> = {
  plain: "bg-white text-game-bib-ink ring-1 ring-game-bib-line",
  gold: "bg-game-gold text-game-night",
  me: "bg-game-night text-game-lane ring-2 ring-game-gold",
};

// The red strip stays on the white bib only: on gold or night it would read as a state.
const SIZE: Record<BibSize, { box: string; strip: string }> = {
  sm: {
    box: "h-6 min-w-8 px-1 text-[15px] rounded-[3px]",
    strip: "pb-[3px] shadow-[inset_0_-3px_0_var(--game-action)]",
  },
  md: {
    box: "h-[34px] min-w-12 px-1.5 text-[21px] rounded",
    strip: "pb-[5px] shadow-[inset_0_-5px_0_var(--game-action)]",
  },
  lg: {
    box: "h-12 min-w-16 px-2 text-[30px] rounded-md",
    strip: "pb-[7px] shadow-[inset_0_-7px_0_var(--game-action)]",
  },
};

/**
 * A bib (#1456, game direction): the player's number or rank, in black on white paper with a red
 * strip, like a real bib. Gold for the leaders, night ringed with gold for the player. A long
 * number widens the bib instead of shrinking; a missing one leaves the paper blank.
 */
export function Bib({
  number,
  tone = "plain",
  size = "md",
  band,
  loading = false,
  className = "",
}: {
  /** Printed large; null when there is none (not given, or not read). */
  number: string | null;
  tone?: BibTone;
  size?: BibSize;
  /** The colour the player chose, painted as the top band (the player's own bib only). */
  band?: BibColor;
  /** The number is on its way: an empty paper that pulses. */
  loading?: boolean;
  className?: string;
}) {
  const { box, strip } = SIZE[size];
  const label = loading ? text.bibLoading : number ? text.bib(number) : text.bibUnknown;
  return (
    <span
      role="img"
      aria-label={label}
      aria-busy={loading || undefined}
      data-tone={tone}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center font-game leading-none font-extrabold whitespace-nowrap tabular-nums shadow-[0_2px_0_rgb(0_0_0/0.25)]",
        box,
        TONE[tone],
        tone === "plain" && strip,
        loading && "animate-pulse opacity-60 motion-reduce:animate-none",
        className,
      )}
    >
      {band && !loading && (
        <span
          aria-hidden="true"
          data-band={band}
          className={cn("absolute inset-x-0 top-0 h-[18%] rounded-t-[inherit]", BIB_BAND[band])}
        />
      )}
      {!loading && number && <span aria-hidden="true">{number}</span>}
    </span>
  );
}
