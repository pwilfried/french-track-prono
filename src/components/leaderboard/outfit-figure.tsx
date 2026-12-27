"use client";

import { figureOf } from "@/components/game/figure-outfit";
import { PlayerFigure, type FigureView } from "@/components/game/player-figure";
import type { Outfit } from "@/domain/outfit";

/**
 * The figure of a player in a ranking (#2584). A client component: rows rendered on the server send
 * the outfit only to the browser, not the drawing of every player, folded ones included.
 */
export function OutfitFigure({
  outfit,
  ...props
}: {
  outfit: Outfit;
  view: FigureView;
  size: number;
  decorative?: boolean;
  className?: string;
}) {
  return <PlayerFigure outfit={figureOf(outfit)} {...props} />;
}
