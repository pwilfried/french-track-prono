"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

import { scopeChipClass } from "./scope-chips";
import { ChevronDown } from "@/components/game/icons";

/** A competition the sheet offers, and where its ranking is. */
export type RankableCompetition = { slug: string; name: string; href: string };

/**
 * « 🏟️ Une compétition ▾ » (#1435): the last chip of « Général », which opens a sheet with the
 * competitions of the season, the most recent first. Choosing one shows its ranking, and its name
 * in the chip. Nothing shows when the season has none.
 */
export function CompetitionSheet({
  competitions,
  chosen,
}: {
  competitions: RankableCompetition[];
  /** The competition shown, if any: the chip names it. */
  chosen: { slug: string; name: string } | null;
}) {
  const text = messages.ranking.competitionSheet;
  const [open, setOpen] = useState(false);
  if (competitions.length === 0 && !chosen) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-current={chosen ? "page" : undefined}
        onClick={() => setOpen(true)}
        className={cn(
          scopeChipClass,
          "max-w-full",
          chosen
            ? "bg-foreground font-bold text-background"
            : "border border-border bg-card font-semibold text-foreground",
        )}
      >
        <span className="truncate">{text.chip(chosen?.name ?? null)}</span>
        <ChevronDown className="size-4 shrink-0" />
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={text.sheetTitle(competitions.length)}
      >
        {competitions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.empty}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {competitions.map((competition) => {
              const selected = competition.slug === chosen?.slug;
              return (
                <li key={competition.slug}>
                  <Link
                    href={competition.href}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex min-h-14 items-center rounded-card px-4 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [overflow-wrap:anywhere]",
                      selected
                        ? "border-2 border-game-gold"
                        : "border border-border",
                    )}
                  >
                    {competition.name}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </BottomSheet>
    </>
  );
}
