"use client";

import Link from "next/link";
import { useState } from "react";

import type { MyRankingPlace } from "@/application/ranking-page";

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

/**
 * The player's place in each season, by year (« 2027 »), and in the total of all seasons
 * (`ALL_SEASONS`); a season without a key, or null, is a season the player did not play.
 */
export type SeasonPlaces = Record<string, MyRankingPlace | null>;

/** The places of the sheet: read when it opens, once. */
type PlacesState = SeasonPlaces | "loading" | "error" | null;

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
  places,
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
  /**
   * The player's rank and points in each season (« Général » and the profile), read when the
   * sheet opens: never for every page shown.
   */
  places?: () => Promise<SeasonPlaces>;
}) {
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<PlacesState>(null);
  const openSheet = () => {
    setOpen(true);
    if (!places || (read !== null && read !== "error")) return;
    setRead("loading");
    places().then(setRead, () => setRead("error"));
  };
  // A line's place: absent without places to read, or when they could not be read.
  const placeOf = (key: string): LinePlace =>
    !places || read === null || read === "error"
      ? undefined
      : read === "loading"
        ? "loading"
        : (read[key] ?? null);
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
        onClick={openSheet}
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
        <p className="mb-3 text-sm text-game-ink-soft">
          {note ?? (places ? text.sheetIntroMine : text.sheetIntro)}
        </p>
        <ul className="flex flex-col gap-2">
          {seasons.map((option) => (
            <SeasonLine
              key={option.season}
              href={option.href}
              selected={option.season === shown}
              name={text.name(seasonName(option.season))}
              state={text.state[option.state]}
              place={placeOf(String(option.season))}
              onPick={() => setOpen(false)}
            />
          ))}
          {all && (
            <SeasonLine
              href={all.href}
              selected={shown === ALL_SEASONS}
              name={text.all}
              state={text.allState}
              place={placeOf(ALL_SEASONS)}
              onPick={() => setOpen(false)}
            />
          )}
        </ul>
      </BottomSheet>
    </>
  );
}

/** The player's place on a line: none to show, being read, not played (null), or read. */
type LinePlace = MyRankingPlace | null | "loading" | undefined;

/** A line of the sheet: a season, or the total of all seasons; a tap picks it and closes. */
function SeasonLine({
  href,
  selected,
  name,
  state,
  place,
  onPick,
}: {
  href: string;
  selected: boolean;
  name: string;
  state: string;
  place: LinePlace;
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
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-bold">{name}</span>
          <span className="text-sm text-game-ink-soft">{state}</span>
        </span>
        {place !== undefined && <PlaceFigures place={place} />}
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

/** My rank and points at the end of a line of the sheet, or « Pas joué ». */
function PlaceFigures({ place }: { place: MyRankingPlace | null | "loading" }) {
  if (place === "loading") {
    return <span className="shrink-0 text-sm text-game-ink-soft">{text.placesLoading}</span>;
  }
  if (place === null) {
    return <span className="shrink-0 text-sm text-game-ink-soft">{text.notPlayed}</span>;
  }
  return (
    <span className="flex shrink-0 flex-col items-end">
      <span className="font-game text-xl leading-none font-black tabular-nums">
        {text.myRank(place.rank)}
      </span>
      <span className="text-sm text-game-ink-soft tabular-nums">{text.myPoints(place.points)}</span>
    </span>
  );
}

/**
 * « Général », a season the player did not play (#1963): where their rank is, and a link to that
 * season, instead of the plain « not ranked yet ».
 */
export function NotPlayedSeason({
  shown,
  elsewhere,
}: {
  shown: number;
  /** The season where the player has points, their place there, and its ranking. */
  elsewhere: { season: number; href: string; place: MyRankingPlace };
}) {
  return (
    <section
      role="status"
      className="flex flex-col gap-2 rounded-3xl border-2 border-game-gold bg-game-card p-4"
    >
      <h2 className="font-bold">{text.notPlayedTitle(seasonName(shown))}</h2>
      <p className="text-sm text-game-ink-soft">
        {text.rankElsewhere(seasonName(elsewhere.season))}
        <strong className="text-base text-game-ink">
          {text.rankElsewherePlace(elsewhere.place.rank, elsewhere.place.points)}
        </strong>
        .
      </p>
      <Link href={elsewhere.href} className={cn(GAME_ACTION_BUTTON, "mt-1")}>
        {text.see(seasonName(elsewhere.season))}
      </Link>
    </section>
  );
}
