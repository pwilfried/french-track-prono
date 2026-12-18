"use client";

import { Fragment, useState, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { raceItems } from "@/components/leaderboard/race-rows";

const text = messages.ranking.race;

/**
 * The lines of a league ranking, cut like the race (#1872, rule of #1488): above 15 players, the
 * podium, the player with the neighbours and the last; « see all » opens the rest in place.
 * The lines are drawn by the server; only the cut is decided here.
 */
export function LeagueRankingList({
  lines,
}: {
  lines: { key: string; me: boolean; node: ReactNode }[];
}) {
  const [all, setAll] = useState(false);
  const items = raceItems(lines, all);
  const foldable = all || items.length < lines.length;
  return (
    <>
      <ol aria-label={messages.leaderboard.label} className="flex flex-col">
        {items.map((item, index) =>
          "gap" in item ? (
            <li
              key={`gap-${index}`}
              aria-hidden="true"
              className="my-1 rounded-lg border border-dashed border-game-edge px-2 py-1.5 text-center text-xs font-bold text-game-ink-soft"
            >
              {item.gap === "between" ? text.between(item.hidden) : text.below(item.hidden)}
            </li>
          ) : (
            <Fragment key={item.key}>{item.node}</Fragment>
          ),
        )}
      </ol>
      {foldable && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="min-h-11 self-center rounded-full px-4 text-sm font-bold text-game-ink-soft underline underline-offset-4"
        >
          {all ? text.backToMe : text.seeAll(lines.length)}
        </button>
      )}
    </>
  );
}
