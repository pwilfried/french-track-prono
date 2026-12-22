"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { Calendar, Check, ChevronDown, Circle } from "@/components/game/icons";
import { PAGE_TITLE } from "@/components/game/section-title";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { ALL_SEASONS, seasonName } from "@/domain/season";
import { cn } from "@/lib/utils";

const text = messages.seasonChoice;

/** A season the picker offers, and where its ranking is. */
export type SeasonOption = {
  season: number;
  href: string;
  state: "current" | "over" | "coming";
};

const PILL =
  "inline-flex min-h-11 max-w-full items-center gap-2 self-start rounded-full border border-game-edge-strong bg-game-card px-4 font-bold text-game-ink";

/**
 * The season of a ranking (#1963), the same everywhere (« Général », a league, the profile):
 * « Saison 2026-27 » under the title, which opens a sheet with one line per season; a tap picks
 * one and keeps it in the address. With one season, its name alone, nothing to tap.
 */
export function SeasonPicker({
  seasons,
  shown,
  note,
  all,
}: {
  seasons: SeasonOption[];
  /** The season shown, or the total of all seasons. */
  shown: number | typeof ALL_SEASONS;
  /** A line under the title of the sheet (a league says where its points come from). */
  note?: string;
  /**
   * The total of all seasons, the last line of the sheet (« Général » and the profile only: a
   * league plays season by season).
   */
  all?: { href: string };
}) {
  const [open, setOpen] = useState(false);
  const label = shown === ALL_SEASONS ? text.all : text.name(seasonName(shown));
  if (seasons.length < 2) {
    return (
      <p className={PILL}>
        <Calendar className="size-4 shrink-0" />
        <span className="truncate">{label}</span>
      </p>
    );
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          PILL,
          "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold",
        )}
      >
        <Calendar className="size-4 shrink-0" />
        <span className="truncate">{label}</span>
        <ChevronDown className="size-4 shrink-0" />
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={text.sheetTitle} game>
        <p className="mb-3 text-sm text-game-ink-soft">{note ?? text.sheetIntro}</p>
        <ul className="flex flex-col gap-2">
          {seasons.map((option) => (
            <SeasonLine
              key={option.season}
              href={option.href}
              selected={option.season === shown}
              name={text.name(seasonName(option.season))}
              state={text.state[option.state]}
              onPick={() => setOpen(false)}
            />
          ))}
          {all && (
            <SeasonLine
              href={all.href}
              selected={shown === ALL_SEASONS}
              name={text.all}
              state={text.allState}
              onPick={() => setOpen(false)}
            />
          )}
        </ul>
      </BottomSheet>
    </>
  );
}

/** A line of the sheet: a season, or the total of all seasons; a tap picks it and closes. */
function SeasonLine({
  href,
  selected,
  name,
  state,
  onPick,
}: {
  href: string;
  selected: boolean;
  name: string;
  state: string;
  onPick: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={selected ? "true" : undefined}
        onClick={onPick}
        className={cn(
          "flex min-h-14 items-center gap-3 rounded-2xl px-4 py-2 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-game-gold",
          selected ? "border-2 border-game-gold bg-game-nav" : "border border-game-edge-strong",
        )}
      >
        {selected ? (
          <Check className="size-6 shrink-0 rounded-full bg-game-gold p-1 text-game-night" />
        ) : (
          <Circle className="size-6 shrink-0 text-game-ink-soft" />
        )}
        <span className="flex min-w-0 flex-col">
          <span className="font-bold">{name}</span>
          <span className="text-sm text-game-ink-soft">{state}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * A season without any point (#1963): never a list of zeros, but where the points are and a link
 * to that season.
 */
export function SeasonWithoutPoints({
  shown,
  withPoints,
  body,
}: {
  shown: number;
  withPoints: { season: number; href: string };
  /** Where the points are: « Les points de la ligue sont dans la saison 2026-27. » */
  body: string;
}) {
  return (
    <section
      role="status"
      className="flex flex-col gap-2 rounded-3xl border-2 border-game-gold bg-game-card p-4"
    >
      <h2 className={`${PAGE_TITLE} text-2xl`}>{text.noPointsTitle(seasonName(shown))}</h2>
      <p>{body}</p>
      <p className="text-sm text-game-ink-soft">{text.sheetIntro}</p>
      <Link href={withPoints.href} className={cn(GAME_ACTION_BUTTON, "mt-1")}>
        {text.see(seasonName(withPoints.season))}
      </Link>
    </section>
  );
}
