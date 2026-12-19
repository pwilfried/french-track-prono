import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/*
 * The drawings of the loading skeletons in the game direction (#1855, mock-up boards/1855): empty
 * tartan lanes, bibs and podium steps, no text, no emoji. All of them are `aria-hidden`; the page
 * frame (`PageSkeleton`) carries the one loading text for screen readers. A glint crosses them
 * unless the player asked for less motion (`.skeleton-sweep`, globals.css).
 */

/** An empty bar: a title, a line of text, a figure. */
export function SkeletonBar({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("skeleton-sweep block h-3 rounded-md bg-game-tile", className)}
    />
  );
}

/** An empty bib: the number plate of an athlete or a player. */
export function SkeletonBib({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("skeleton-sweep block h-6 w-8 shrink-0 rounded bg-game-tile", className)}
    />
  );
}

/** A white card with an empty body, for the tiles and blocks that are not lists. */
export function SkeletonCard({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden
      className={cn("skeleton-sweep rounded-[18px] bg-game-card ring-1 ring-game-edge", className)}
    >
      {children}
    </div>
  );
}

const BAR_WIDTHS = ["64%", "52%", "72%", "44%", "58%", "68%"];

/**
 * Empty tartan lanes with white lane lines: one row per lane, a bib, a bar and (optionally) a
 * pill. `rowClassName` sets the lane height so the skeleton has the height of the loaded list.
 */
export function SkeletonLanes({
  count,
  rowClassName = "h-16",
  withBib = true,
  withPill = false,
  className,
}: {
  count: number;
  rowClassName?: string;
  withBib?: boolean;
  withPill?: boolean;
  className?: string;
}) {
  return (
    <div aria-hidden className={cn("overflow-hidden rounded-[14px] bg-game-tartan/25", className)}>
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={cn(
            "skeleton-sweep flex items-center gap-3 px-3",
            i > 0 && "border-t border-game-lane/70",
            rowClassName,
          )}
        >
          {withBib ? <span className="h-7 w-8 shrink-0 rounded bg-game-tile" /> : null}
          <span className="flex flex-1 flex-col gap-1.5">
            <span
              className="h-3 rounded-md bg-game-ink/15"
              style={{ width: BAR_WIDTHS[i % BAR_WIDTHS.length] }}
            />
            <span className="h-2 w-2/5 rounded-md bg-game-ink/10" />
          </span>
          {withPill ? <span className="h-6 w-14 shrink-0 rounded-full bg-game-ink/10" /> : null}
        </div>
      ))}
    </div>
  );
}

/** The three podium steps (2, 1, 3) in silver, gold and bronze, with dotted circles, no digits. */
export function SkeletonPodium() {
  const steps = [
    { step: "h-16", ring: "border-game-medal-silver-ink", disc: "size-11" },
    { step: "h-24", ring: "border-game-medal-gold-ink", disc: "size-14" },
    { step: "h-12", ring: "border-game-medal-bronze-ink", disc: "size-10" },
  ];
  return (
    <div
      aria-hidden
      className="flex items-end justify-center gap-2 rounded-[18px] bg-game-card px-4 pt-4 ring-1 ring-game-edge"
    >
      {steps.map(({ step, ring, disc }) => (
        <div key={ring} className="flex w-[30%] flex-col items-center gap-2">
          <span className={cn("skeleton-sweep rounded-full border-2 border-dashed", ring, disc)} />
          <span className={cn("w-full rounded-t-lg border-2 border-b-0", ring, step)} />
        </div>
      ))}
    </div>
  );
}

/** A row of tabs or day buttons, empty. */
export function SkeletonTabs({ count, className }: { count: number; className?: string }) {
  return (
    <div aria-hidden className={cn("flex gap-2", className)}>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="skeleton-sweep h-11 flex-1 rounded-[10px] bg-game-card ring-1 ring-game-edge"
        />
      ))}
    </div>
  );
}
