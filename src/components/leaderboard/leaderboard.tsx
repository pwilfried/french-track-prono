import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import { withGaps } from "@/domain/ranking";

import { RankingRow, type LeaderboardRow } from "./ranking-row";

export type { LeaderboardRow } from "./ranking-row";

/**
 * A ranking (league or general): position, bib, pseudo, move, points. Tied players share the
 * position and are marked "ex æquo"; the signed-in player's row is highlighted. A page of a long
 * ranking gives each row its `line` (#1854): « N joueurs » stands where rows were not read.
 */
export function Leaderboard({
  rows,
  meId,
  status = "ready",
  retryHref = "",
  total,
  skip = 0,
  lantern = false,
}: {
  rows: (LeaderboardRow & { line?: number })[];
  meId?: string;
  status?: "ready" | "loading" | "error";
  retryHref?: string;
  /** Every player ranked, when the rows are a page of the ranking (#1854). */
  total?: number;
  /** Rows already shown on the podium: the list starts after them (#1131). */
  skip?: number;
  /** Mark the last row « Lanterne rouge » (a league). */
  lantern?: boolean;
}) {
  if (status === "error") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-card bg-muted p-4">
        <p>{messages.leaderboard.error}</p>
        <Link href={retryHref} className={buttonVariants({ variant: "outline" })}>
          {messages.errors.retry}
        </Link>
      </div>
    );
  }
  if (status === "loading") {
    return (
      <div role="status" aria-label={messages.leaderboard.loading} className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-14 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <p className="rounded-card bg-muted p-4 text-muted-foreground">
        {messages.leaderboard.empty}
      </p>
    );
  }

  const sharing = new Map<number, number>();
  for (const row of rows) sharing.set(row.rank, (sharing.get(row.rank) ?? 0) + 1);
  const listed = rows.slice(skip);
  const items = listed.every((r) => r.line !== undefined)
    ? withGaps(listed as (LeaderboardRow & { line: number })[])
    : listed;
  const last = rows.length > 1 ? rows.at(-1) : undefined;

  if (listed.length === 0) return null;

  const gone = rows.some((r) => r.departure);
  return (
    <>
      <ol
        aria-label={messages.leaderboard.label}
        className="flex flex-col gap-0.5 rounded-card bg-game-card p-2 ring-1 ring-game-line"
      >
        {/* The header of the points column: the rows show bare figures under it (#706). */}
        <li
          aria-hidden
          className="flex justify-end px-2 text-[11px] font-bold text-muted-foreground"
        >
          {messages.leaderboard.pointsColumn}
        </li>
        {items.map((row, index) =>
          // « 36 joueurs »: the players between two rows read.
          "gap" in row ? (
            <li
              key={`gap-${index}`}
              aria-hidden
              className="py-1 text-center text-xs font-bold text-muted-foreground"
            >
              {messages.ranking.gap(row.gap)}
            </li>
          ) : (
            <RankingRow
              key={row.userId}
              row={row}
              me={row.userId === meId}
              tied={(sharing.get(row.rank) ?? 0) > 1}
              total={total ?? rows.length}
              lantern={lantern && row === last && !row.departure}
            />
          ),
        )}
      </ol>
      {gone && (
        <p className="px-1 text-xs text-muted-foreground">{messages.leaderboard.departureNote}</p>
      )}
    </>
  );
}
