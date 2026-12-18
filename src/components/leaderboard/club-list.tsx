"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";

import { ClubRow, type ClubLine } from "./club-row";
import { RACE_FULL_LIMIT, raceItems, type RaceItem } from "./race-rows";

const text = messages.clubRanking;

/** A club line and whether it is the player's own club. */
export type ClubListLine = { key: string; club: ClubLine; mine: boolean };

/** Clubs shown to a visitor, or to a player without a ranked club, before « Voir tous les clubs ». */
export const CLUB_TOP = 10;

/**
 * The lines of the club ranking (#1876): every club up to `RACE_FULL_LIMIT`; beyond, the podium,
 * the player's club with its neighbours and the last, the clubs left out counted on a line (same
 * cut as the race, #1488). Without a club of the player: the first ten, then the count.
 */
export function clubItems(
  lines: readonly ClubListLine[],
  showAll = false,
): RaceItem<ClubListLine>[] {
  if (showAll || lines.length <= RACE_FULL_LIMIT) return [...lines];
  if (lines.some((l) => l.mine))
    return raceItems(lines.map((l) => ({ ...l, me: l.mine }))).map((i) =>
      "gap" in i ? i : lines.find((l) => l.key === i.key)!,
    );
  return [...lines.slice(0, CLUB_TOP), { gap: "below", hidden: lines.length - CLUB_TOP } as const];
}

/** The ranked clubs, cut when long, with a button to unfold the whole list in place (#1876). */
export function ClubList({ lines }: { lines: ClubListLine[] }) {
  const [all, setAll] = useState(false);
  const items = clubItems(lines, all);
  return (
    <>
      <ol
        aria-label={text.title}
        className="flex flex-col divide-y divide-border overflow-hidden rounded-card bg-game-card ring-1 ring-game-line"
      >
        {items.map((item, index) =>
          "gap" in item ? (
            <li
              key={`gap-${index}`}
              aria-hidden="true"
              className="px-4 py-2 text-center text-xs font-bold text-muted-foreground"
            >
              {item.gap === "between" ? text.between(item.hidden) : text.below(item.hidden)}
            </li>
          ) : (
            <ClubRow key={item.key} club={item.club} mine={item.mine} />
          ),
        )}
      </ol>
      {lines.length > RACE_FULL_LIMIT && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="min-h-11 rounded-xl border border-game-ink-soft/50 px-4 text-sm font-bold text-game-ink focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {all ? text.seeLess : text.seeAll}
        </button>
      )}
    </>
  );
}
