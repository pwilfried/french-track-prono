import type { Outfit } from "@/domain/outfit";

import type { Outfit as FigureOutfit } from "./player-figure";

/** A player's outfit as the figure draws it. */
export function figureOf({ color, patternColor, ...outfit }: Outfit): FigureOutfit {
  return { ...outfit, base: color, stripe: patternColor };
}
