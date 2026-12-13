"use client";

import { useId, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { ClubRank } from "@/domain/club-ranking";

import { decimal } from "./decimal";
import { ChevronDown, ChevronUp } from "@/components/game/icons";

const text = messages.clubRanking;

/** A player of a club, as the ranking reads them. */
export type ClubMember = { userId: string; pseudo: string; points: number };

/**
 * A club line as the browser gets it (#1544): no player id, only `me` for the player's own line.
 * The line is a client component, so these props land in the page.
 */
export type ClubLine = Omit<ClubRank, "clubId"> & {
  members: { pseudo: string; points: number; me: boolean }[];
};

/**
 * One club of the ranking (#1132): rank (the first three on the podium), name, players and average.
 * Touching it unfolds its players with their points; the player's club is highlighted.
 */
export function ClubRow({
  club,
  mine,
  defaultOpen = false,
}: {
  club: ClubLine;
  mine: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  return (
    <li
      aria-current={mine ? "true" : undefined}
      className="flex flex-col aria-[current]:border-l-4 aria-[current]:border-game-gold aria-[current]:bg-game-highlight"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span aria-hidden="true" className="w-7 shrink-0 text-center font-game text-lg font-bold">
          {club.rank}
        </span>
        <span className="sr-only">{text.rank(club.rank)}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold [overflow-wrap:anywhere]">{club.name}</span>
          <span className="text-xs opacity-80">{text.players(club.players)}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end leading-tight">
          <span className="font-game font-bold tabular-nums">{decimal(club.average)}</span>
          <span className="text-xs opacity-80">{text.averageShort}</span>
        </span>
        {open ? (
          <ChevronUp className="size-4 shrink-0 opacity-70" />
        ) : (
          <ChevronDown className="size-4 shrink-0 opacity-70" />
        )}
      </button>
      {open && (
        <ul id={listId} aria-label={text.membersOf(club.name)} className="flex flex-col px-4 pb-3">
          {club.members.map((m, i) => (
            <li
              key={i}
              className={`flex min-h-9 items-center justify-between gap-3 border-t border-border/60 pl-10 text-sm ${m.me ? "font-bold" : ""}`}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{m.pseudo}</span>
              <span className="shrink-0 font-game tabular-nums">{text.points(m.points)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
