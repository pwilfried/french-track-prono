import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

import type { LeaderboardRow } from "./ranking-row";

/** Steps drawn 2-1-3 (#551): the order in the list stays 1-2-3 for screen readers. */
const STEPS = [
  {
    order: "order-2",
    height: "h-24",
    medal: "border-game-medal-gold",
  },
  {
    order: "order-1",
    height: "h-16",
    medal: "border-game-medal-silver",
  },
  {
    order: "order-3",
    height: "h-12",
    medal: "border-game-medal-bronze",
  },
] as const;

/**
 * The first three of a ranking on a podium (#551), steps 2-1-3, with their medals, pseudos and
 * points; the player's own place is outlined. Nothing while nobody has points.
 */
export function Podium({
  rows,
  meId,
  status = "ready",
}: {
  rows: LeaderboardRow[];
  meId?: string;
  status?: "ready" | "loading";
}) {
  if (status === "loading") {
    return (
      <div
        role="status"
        aria-label={messages.leaderboard.loading}
        className="grid grid-cols-3 items-end gap-2"
      >
        {["h-28", "h-36", "h-24"].map((h) => (
          <div
            key={h}
            className={cn(h, "animate-pulse rounded-2xl bg-card motion-reduce:animate-none")}
          />
        ))}
      </div>
    );
  }
  const top = rows.slice(0, 3).filter((row) => row.points > 0);
  if (top.length === 0) return null;

  return (
    <ol
      aria-label={messages.leaderboard.podium}
      className="-mx-4 grid grid-cols-3 items-end gap-2 bg-game-tartan px-4 pt-5"
    >
      {top.map((row, index) => {
        const step = STEPS[index]!;
        const me = row.userId === meId;
        return (
          <li
            key={row.userId}
            aria-current={me ? "true" : undefined}
            aria-label={messages.leaderboard.podiumPlace(row.rank, row.pseudo, row.points)}
            className={cn("flex min-w-0 flex-col items-center gap-1", step.order)}
          >
            <span
              className={cn(
                "w-full text-center text-sm font-bold leading-tight text-game-lane [overflow-wrap:anywhere]",
                me && "rounded-md bg-game-gold px-1 text-game-night",
              )}
            >
              {row.pseudo}
            </span>
            <span className="font-game text-sm font-bold text-game-lane tabular-nums">
              {messages.format.pts(row.points)}
            </span>
            <span
              aria-hidden
              className={cn(
                "grid w-full place-items-start justify-items-center rounded-t-md border-t-8 bg-game-lane pt-1 font-game text-4xl leading-none font-black text-game-night",
                step.height,
                step.medal,
                me && "ring-2 ring-game-gold",
              )}
            >
              {row.rank}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
