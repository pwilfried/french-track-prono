import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { Animal } from "@/components/band/animal";
import type { Animal as AnimalName } from "@/domain/band";
import { cn } from "@/lib/utils";

export type ScopeChip = {
  id: string;
  label: string;
  href: string;
  selected: boolean;
  /** A family of the band (#1342): its drawing before the label. */
  animal?: AnimalName;
};

/** The look of a chip, shared with the « ＋ Autre famille » button (#1342). */
export const scopeChipClass =
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The dashed look of a chip that adds a scope rather than picks one. */
export const addChipClass = cn(
  scopeChipClass,
  "border border-dashed border-border font-semibold text-foreground",
);

/**
 * The scope of the ranking as a row of buttons that scrolls sideways, without scrollbar (#1131):
 * one chip per league or competition, or, with `wrap`, chips that go to the next line (« Général »
 * with the families, #1342). Each chip is a link, so the view stays in the URL. `extra` is a last
 * link that is no scope (« ＋ Créer ou rejoindre »); `trailing` last elements of any kind (the
 * sheets « ＋ Autre famille » and « 🏟️ Une compétition ▾ », #1342, #1435).
 */
export function ScopeChips({
  chips,
  extra,
  trailing,
  wrap = false,
}: {
  chips: ScopeChip[];
  extra?: { label: string; href: string };
  trailing?: ReactNode[];
  wrap?: boolean;
}) {
  return (
    <nav aria-label={messages.ranking.scopeLabel}>
      <ul
        className={cn(
          "flex gap-2 py-0.5",
          wrap
            ? "flex-wrap"
            : "-mx-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        )}
      >
        {chips.map((chip) => (
          <li key={chip.id} className={cn("flex", wrap && "min-w-0")}>
            <Link
              href={chip.href}
              aria-current={chip.selected ? "page" : undefined}
              className={cn(
                scopeChipClass,
                chip.animal && "pl-1.5",
                wrap && "max-w-full",
                chip.selected
                  ? "bg-game-gold font-bold text-game-night"
                  : "bg-game-card font-semibold text-game-ink ring-1 ring-game-chip-line ring-inset",
              )}
            >
              {chip.animal && <Animal kind={chip.animal} className="size-8" />}
              <span className={cn(wrap && "truncate")}>{chip.label}</span>
            </Link>
          </li>
        ))}
        {extra && (
          <li className="flex">
            <Link href={extra.href} className={addChipClass}>
              {extra.label}
            </Link>
          </li>
        )}
        {trailing?.map((element, i) => (
          <li key={i} className="flex min-w-0">
            {element}
          </li>
        ))}
      </ul>
    </nav>
  );
}
