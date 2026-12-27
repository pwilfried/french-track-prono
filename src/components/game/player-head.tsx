import { OutfitFigure } from "@/components/leaderboard/outfit-figure";
import type { Outfit } from "@/domain/outfit";
import { cn } from "@/lib/utils";

/**
 * The head of a player next to their name (#2585): in lists, feeds, reveals and duels. Decorative,
 * so the name must be written beside it. Athletes never get one: they wear their country's singlet.
 */
export function PlayerHead({
  outfit,
  size = 32,
  mine = false,
  className,
}: {
  outfit: Outfit;
  /** Width and height in px. */
  size?: number;
  /** The reader's own head, ringed with gold. */
  mine?: boolean;
  className?: string;
}) {
  return (
    <OutfitFigure
      outfit={outfit}
      view="head"
      size={size}
      decorative
      className={cn(mine && "ring-2 ring-game-gold", className)}
    />
  );
}
