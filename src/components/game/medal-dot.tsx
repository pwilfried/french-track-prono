import { cn } from "@/lib/utils";

const TONE = {
  1: "bg-game-medal-gold",
  2: "bg-game-medal-silver",
  3: "bg-game-medal-bronze",
} as const;

/**
 * A round medal for a place (#1725): the figure 1, 2 or 3 in Barlow Condensed on the medal colour.
 * It does not change with the theme. Any other rank is a plain figure on the inset.
 */
export function MedalDot({
  rank,
  size = "md",
  className = "",
}: {
  rank: number;
  size?: "sm" | "md";
  className?: string;
}) {
  const medal = rank >= 1 && rank <= 3;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-game leading-none font-black tabular-nums",
        size === "sm" ? "size-6 text-[15px]" : "size-8 text-lg",
        medal ? `${TONE[rank as 1 | 2 | 3]} text-game-night` : "bg-game-inset text-game-ink-soft",
        className,
      )}
    >
      {rank}
    </span>
  );
}
