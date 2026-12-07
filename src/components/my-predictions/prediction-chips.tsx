import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.myPredictions;

export type PredictionChip = "todo" | "placed" | "scored";

export const PREDICTION_CHIPS: PredictionChip[] = ["todo", "placed", "scored"];

/**
 * The three chips of « Mes pronos » (#1347): « À faire · n », « Posés · n », « Corrigés », as
 * equal radio-like links; the one shown in gold, the others outlined.
 */
export function PredictionChips({
  selected,
  counts,
  hrefOf,
}: {
  selected: PredictionChip;
  /** The count shown on a chip; absent: no count (« Corrigés »). */
  counts: Partial<Record<PredictionChip, number>>;
  hrefOf: (chip: PredictionChip) => string;
}) {
  return (
    <nav aria-label={text.chipsLabel}>
      <ul className="grid grid-cols-3 gap-2">
        {PREDICTION_CHIPS.map((chip) => {
          const active = chip === selected;
          const count = counts[chip];
          const label = text.chips[chip];
          return (
            <li key={chip}>
              <Link
                href={hrefOf(chip)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center whitespace-nowrap rounded-full border px-1 text-[13px] font-semibold",
                  active
                    ? "border-secondary bg-secondary text-secondary-foreground"
                    : "border-border text-foreground",
                )}
              >
                {count === undefined ? label : text.chipCount(label, count)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
