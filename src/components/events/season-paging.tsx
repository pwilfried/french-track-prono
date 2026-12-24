"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { seasonShown } from "@/domain/competition-search";
import { seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

import { ChevronDown } from "../game/icons";
import { BottomSheet } from "../ui/bottom-sheet";

const text = messages.competitions.sheet;

/**
 * The state shared by the competition pickers (#2046, #2047): the season shown among those with a
 * finished competition, the « Voir plus » pages and the season sheet open or not.
 */
export function useSeasonPaging(seasons: number[], preferred: number | null) {
  const [picked, setPicked] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "seasons">("list");
  const [pages, setPages] = useState(1);
  const wanted = picked !== null && seasons.includes(picked) ? picked : preferred;
  return {
    season: seasonShown(seasons, wanted),
    view,
    pages,
    openSeasons: () => setView("seasons"),
    backToList: () => setView("list"),
    resetPages: () => setPages(1),
    morePages: () => setPages((n) => n + 1),
    pickSeason: (next: number) => {
      setPicked(next);
      setPages(1);
      setView("list");
    },
  };
}

/** The button that opens the season sheet, named by the season shown. */
export function SeasonButton({ season, onClick }: { season: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className="flex min-h-11 w-full items-center justify-between rounded-full border border-border bg-card px-4 font-bold"
    >
      {messages.seasonChoice.name(seasonName(season))}
      <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
    </button>
  );
}

/** « Voir plus (n) » under the finished competitions of the season. */
export function MoreButton({ hidden, onMore }: { hidden: number; onMore: () => void }) {
  return (
    <button
      type="button"
      onClick={onMore}
      className="min-h-11 w-full rounded-full border border-border font-bold"
    >
      {text.more(hidden)}
    </button>
  );
}

/** The sheet where the season is chosen, in place of the list. */
export function SeasonSheet({
  open,
  onClose,
  seasons,
  season,
  onPick,
  onBack,
}: {
  open: boolean;
  onClose: () => void;
  seasons: number[];
  season: number | null;
  onPick: (season: number) => void;
  onBack: () => void;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title={text.seasonTitle}>
      <button
        type="button"
        onClick={onBack}
        className="mb-3 min-h-11 rounded-full px-3 text-sm font-bold underline"
      >
        {text.back}
      </button>
      <p className="mb-3 text-sm text-muted-foreground">{text.seasonIntro}</p>
      <ul className="flex flex-col gap-1.5">
        {seasons.map((s) => (
          <li key={s}>
            <button
              type="button"
              aria-pressed={s === season}
              onClick={() => onPick(s)}
              className={cn(
                "flex min-h-14 w-full items-center justify-between rounded-2xl border-2 px-4 py-2 text-left font-bold",
                s === season ? "border-brand bg-brand-soft" : "border-transparent bg-card",
              )}
            >
              {messages.seasonChoice.name(seasonName(s))}
              {s === season && <span aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
