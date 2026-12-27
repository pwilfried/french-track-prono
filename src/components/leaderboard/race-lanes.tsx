"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { OutfitFigure } from "@/components/leaderboard/outfit-figure";
import { PlayerCard } from "@/components/leaderboard/player-card";
import { PlayerName, RankingItem } from "@/components/leaderboard/player-name";
import {
  RACE_FULL_LIMIT,
  raceItems,
  type RaceItem,
  type RaceLane,
} from "@/components/leaderboard/race-rows";
import { cn } from "@/lib/utils";

const text = messages.ranking.race;

const RANK_TONE = ["text-game-medal-gold", "text-game-medal-silver", "text-game-medal-bronze"];

/** The finish line: a chequered strip before the points. */
const FINISH =
  "bg-[repeating-conic-gradient(var(--game-finish)_0_25%,var(--game-lane)_0_50%)] bg-[length:8px_8px]";

/** Width of the head of a runner, in px. */
const HEAD = 44;

/**
 * The race (#1488, #1447): one lane per player on the tartan, the rank on the left, the head of
 * their figure (#2584) as far as their points: the further right, the more points, written past
 * the chequered finish line. The podium ranks in gold, silver and bronze, the player's lane is
 * night blue with gold points. A league of more than 15 shows the podium, the player and the
 * neighbours, the last, and a button for everyone. `tonight` prints the points as « +24 ».
 *
 * A client component: it gets lanes without any player id (#1544); `RankingRace` makes them.
 */
export function RaceLanes({
  lanes,
  total = lanes.length,
  max: maxPoints,
  fixed = false,
  skip = 0,
  tonight = false,
  lantern = false,
  title = text.title,
  caption,
}: {
  /** Every lane, or (`fixed`) the lanes and gaps already cut by the server. */
  lanes: RaceItem<RaceLane>[];
  /** Players in the whole race, when `lanes` is cut (`fixed`). */
  total?: number;
  /** Most points of the whole race, when `lanes` is cut (`fixed`). */
  max?: number;
  /** `lanes` is already the cut race: no button for everyone (#1549). */
  fixed?: boolean;
  /** Lanes already shown on the podium: the race starts after them (#2584). */
  skip?: number;
  /** Points of the evening: « +24 », and « 0 » without a sign. */
  tonight?: boolean;
  /** Mark the last lane « Lanterne rouge » (a league). */
  lantern?: boolean;
  title?: string;
  /** Right of the title: « après Zurich, 28 août ». */
  caption?: string;
}) {
  const [all, setAll] = useState(false);
  const rows = lanes.filter((lane): lane is RaceLane => !("gap" in lane));
  if (rows.length === 0) {
    return (
      <p className="rounded-2xl bg-game-card p-4 text-game-ink-soft ring-1 ring-game-line">
        {messages.leaderboard.empty}
      </p>
    );
  }
  const max = Math.max(1, maxPoints ?? 0, ...rows.slice(skip).map((r) => r.points));
  // The cut counts the whole race; its first three lanes are always shown, so always skippable.
  const items = (fixed ? lanes : raceItems(rows, all)).slice(skip);
  if (items.length === 0) return null;
  return (
    <section aria-label={text.label} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-game text-3xl leading-none font-black uppercase">{title}</h2>
        {caption && (
          <p className="text-sm text-game-ink-soft [overflow-wrap:anywhere]">{caption}</p>
        )}
      </div>
      <div className="relative -mx-4 overflow-hidden bg-game-tartan">
        <ol aria-label={messages.leaderboard.label} className="flex flex-col">
          {items.map((item, index) => {
            if ("gap" in item) {
              return (
                <li
                  key={`gap-${index}`}
                  aria-hidden="true"
                  className="bg-black/20 px-4 py-2 text-center text-xs font-bold text-white"
                >
                  {item.gap === "between" ? text.between(item.hidden) : text.below(item.hidden)}
                </li>
              );
            }
            const me = item.me;
            const tied = item.tied;
            const lanternRow = lantern && item.last && !item.departure;
            const note = [
              item.departure ? messages.leaderboard.departure[item.departure] : null,
              tied ? text.tie : null,
              lanternRow ? messages.ranking.lantern : null,
            ].filter(Boolean);
            return (
              <RankingItem
                key={item.key}
                id={me ? "moi" : undefined}
                current={me}
                card={
                  <div className="pr-3">
                    <PlayerCard
                      pseudo={item.pseudo}
                      outfit={item.outfit}
                      club={item.club ?? null}
                      rank={item.rank}
                      total={total}
                      me={me}
                    />
                  </div>
                }
                className={cn(
                  "scroll-mt-24 border-b-2 border-white pl-3 text-white",
                  me && "bg-game-night",
                  item.departure && "opacity-70",
                )}
              >
                <span
                  className={cn(
                    "w-7 shrink-0 text-center font-game text-2xl font-black tabular-nums",
                    item.rank <= 3 ? RANK_TONE[item.rank - 1] : "text-white",
                  )}
                >
                  <span className="sr-only">
                    {messages.leaderboard.position(item.rank)}
                    {tied ? ` ${messages.leaderboard.tie}` : ""}
                  </span>
                  <span aria-hidden="true">{item.rank}</span>
                </span>
                <span className="flex w-[34%] min-w-0 shrink-0 flex-col text-sm">
                  <PlayerName pseudo={item.pseudo}>{item.pseudo}</PlayerName>
                  {note.length > 0 && <span className="-mt-2 pb-1 text-xs">{note.join(", ")}</span>}
                </span>
                <span className="relative h-12 min-w-0 flex-1">
                  <span
                    className="absolute top-1/2 -translate-y-1/2"
                    style={{ left: `calc((100% - ${HEAD}px) * ${item.points / max})` }}
                  >
                    <OutfitFigure outfit={item.outfit} view="head" size={HEAD} decorative />
                  </span>
                </span>
                <span aria-hidden="true" className={cn("w-2 shrink-0 self-stretch", FINISH)} />
                <span
                  className={cn(
                    "-ml-2.5 flex w-14 shrink-0 items-center justify-center self-stretch font-game text-2xl font-black tabular-nums",
                    me && "bg-game-gold text-game-night",
                  )}
                >
                  <span aria-hidden="true">
                    {tonight ? text.tonightPoints(item.points) : item.points}
                  </span>
                  <span className="sr-only">{messages.leaderboard.points(item.points)}</span>
                </span>
              </RankingItem>
            );
          })}
        </ol>
      </div>
      {!fixed && total > RACE_FULL_LIMIT && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll((value) => !value)}
          className="min-h-11 rounded-xl border border-game-ink-soft/50 px-4 text-sm font-bold text-game-ink focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
        >
          {all ? text.seeLess : text.seeAll(total)}
        </button>
      )}
    </section>
  );
}
