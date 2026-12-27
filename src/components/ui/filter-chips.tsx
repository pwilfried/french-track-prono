import Link from "next/link";

import { Animal } from "@/components/band/animal";
import type { Animal as AnimalName } from "@/domain/band";
import { cn } from "@/lib/utils";

/** One chip: its label and, when given, the count that follows it (« Posés 3 »). */
export type FilterChip = {
  id: string;
  label: string;
  count?: number;
  /** The animal of the family, before the label (#1616). */
  animal?: AnimalName;
};

type Common = {
  /** The name of the group, for screen readers (« Voir les pronos »). */
  label: string;
  chips: readonly FilterChip[];
  selected: string;
};

/**
 * The surface of one chip (#1473, game boards of 12 Dec 2026): the active one in gold with
 * night ink, bold; the others outlined (white at 22 % at night). 44 px high, never wrapped.
 */
export const chipSurface = (active: boolean, withAnimal = false) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    withAnimal && "py-0 pr-3 pl-1.5",
    active
      ? "border-game-gold bg-game-gold font-bold text-game-night"
      : "border-foreground/25 font-semibold text-foreground dark:border-white/22 dark:text-game-ink",
  );

/**
 * The filter chips shared by the app and the back-office (#1473). Links when the filter lives in
 * the URL (`hrefOf`, the active one with `aria-current`), buttons otherwise (`onSelect`, the
 * active one with `aria-pressed`, in a `group`). The row scrolls sideways rather than cutting a label at
 * 320 px. No chip, nothing shows.
 */
export function FilterChips({
  label,
  chips,
  selected,
  hrefOf,
  onSelect,
  wrap = false,
}: Common & {
  /** Goes to the next line instead of scrolling sideways (#1323). */
  wrap?: boolean;
  /** Links: the URL of each filter. */
  hrefOf?: (id: string) => string;
  /** Buttons, when there is no `hrefOf`: what pressing a chip does. */
  onSelect?: (id: string) => void;
}) {
  if (chips.length === 0) return null;
  // Links navigate (a `nav`); buttons only filter what is on screen (a `group`).
  const Row = hrefOf ? "nav" : "div";
  return (
    <Row
      aria-label={label}
      role={hrefOf ? undefined : "group"}
      className={wrap ? undefined : "-mx-1 overflow-x-auto px-1 py-0.5"}
    >
      <ul className={cn("flex gap-2", wrap ? "flex-wrap" : "w-max")}>
        {chips.map((chip) => {
          const active = chip.id === selected;
          const content = (
            <>
              {chip.animal && <Animal kind={chip.animal} className="size-[26px]" />}
              {chip.label}
              {chip.count !== undefined && (
                <>
                  {" "}
                  <span className="font-game text-base tabular-nums">{chip.count}</span>
                </>
              )}
            </>
          );
          return (
            <li key={chip.id}>
              {hrefOf ? (
                <Link
                  href={hrefOf(chip.id)}
                  aria-current={active ? "page" : undefined}
                  className={chipSurface(active, !!chip.animal)}
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelect?.(chip.id)}
                  className={chipSurface(active, !!chip.animal)}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Row>
  );
}
