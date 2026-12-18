import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;

export type PredictionChip = "todo" | "placed" | "scored";

export const PREDICTION_CHIPS: PredictionChip[] = ["todo", "placed", "scored"];

/**
 * The three chips of « Mes pronos » (#1347, #1445): « À jouer · n », « Posés · n », « Corrigés »,
 * light pills (36 px drawn, 44 px to touch); the one shown in gold, the others outlined.
 */
export function PredictionChips({
  selected,
  free = false,
  counts,
  hrefOf,
}: {
  selected: PredictionChip;
  /** A player without a league (#1842): « À jouer » is « Ce soir », nothing is a duty. */
  free?: boolean;
  /** The count shown on a chip; absent: no count (« Corrigés »). */
  counts: Partial<Record<PredictionChip, number>>;
  hrefOf: (chip: PredictionChip) => string;
}) {
  return (
    <nav aria-label={text.chipsLabel}>
      <ul className="flex flex-wrap gap-x-2">
        {PREDICTION_CHIPS.map((chip) => {
          const active = chip === selected;
          const count = counts[chip];
          const label = free && chip === "todo" ? text.chipTonight : text.chips[chip];
          return (
            <li key={chip}>
              <Link
                href={hrefOf(chip)}
                aria-current={active ? "true" : undefined}
                className="group flex min-h-11 items-center"
              >
                <span
                  className={cn(
                    "flex h-9 items-center rounded-full px-4 text-sm font-bold whitespace-nowrap",
                    active
                      ? "bg-game-gold text-game-night"
                      : "text-game-ink ring-1 ring-game-edge-strong ring-inset group-hover:bg-game-tile",
                  )}
                >
                  {count === undefined ? label : text.chipCount(label, count)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
