import { messages } from "@/app/messages.fr";
import type { RankedPlayer } from "@/domain/ranking";
import { cn } from "@/lib/utils";

import { OutfitFigure } from "./outfit-figure";
import { PlayerCard } from "./player-card";
import { PlayerName, RankingItem } from "./player-name";
import { ArrowDown, ArrowUp } from "@/components/game/icons";
import type { Outfit } from "@/domain/outfit";

export type LeaderboardRow = RankedPlayer & {
  outfit: Outfit;
  /** Shown on the player's card (#342). */
  club?: string | null;
  /** Places won (+) or lost (−) since the previous ranking (#551, #661); null or absent: none. */
  change?: number | null;
  /** A league member gone (#1202): their line stays, greyed, with the reason. */
  departure?: "left" | "removed";
};

/** An arrow up for the places won, down for the places lost, 0 for the same place (#551, #661). */
export function Change({ change, className }: { change: number; className?: string }) {
  const style =
    change > 0 ? "text-success-text" : change < 0 ? "text-accent-text" : "text-muted-foreground";
  return (
    <span
      className={cn(
        "flex w-8 shrink-0 items-center justify-center gap-px font-game text-sm font-extrabold tabular-nums",
        style,
        className,
      )}
    >
      <span aria-hidden className="flex items-center">
        {change > 0 ? (
          <>
            <ArrowUp className="size-3" />
            {change}
          </>
        ) : change < 0 ? (
          <>
            <ArrowDown className="size-3" />
            {-change}
          </>
        ) : (
          "0"
        )}
      </span>
      <span className="sr-only">{messages.leaderboard.change(change)}</span>
    </span>
  );
}

/** What decided a player's place, shown under the pseudo. */
function detailOf(row: LeaderboardRow, me: boolean, lantern: boolean): string {
  const parts: string[] = me ? [messages.leaderboard.me] : [];
  if (row.departure) parts.push(messages.leaderboard.departure[row.departure]);
  if (lantern) parts.push(messages.ranking.lantern);
  // No « Pas encore de points » here: the points column already says 0 (#706).
  if (row.perfectPodiums > 0) parts.push(messages.leaderboard.perfect(row.perfectPodiums));
  else if (row.winnersFound > 0) parts.push(messages.leaderboard.winners(row.winnersFound));
  return parts.join(", ");
}

/**
 * One line of a ranking (#551): rank, head of the figure (#2584), pseudo,
 * move, points. The player's own
 * line is highlighted and is the target of « Autour de moi » (`#moi`). Lives in an `<ol>`.
 */
export function RankingRow({
  row,
  me = false,
  tied = false,
  total,
  lantern = false,
}: {
  row: LeaderboardRow;
  me?: boolean;
  tied?: boolean;
  /** Players in the whole ranking, for the player's card. */
  total: number;
  /** The last of a league: « Lanterne rouge ». */
  lantern?: boolean;
}) {
  const detail = detailOf(row, me, lantern);
  return (
    <RankingItem
      id={me ? "moi" : undefined}
      current={me}
      card={
        <PlayerCard
          pseudo={row.pseudo}
          outfit={row.outfit}
          club={row.club ?? null}
          rank={row.rank}
          total={total}
          me={me}
        />
      }
      className={cn(
        "flex min-h-[54px] scroll-mt-24 flex-col rounded-xl px-2 py-1",
        me && "border-2 border-game-gold bg-game-highlight text-game-ink",
        row.departure && !me && "border border-dashed border-border text-muted-foreground",
      )}
    >
      <span className="w-8 shrink-0 text-center font-game text-lg font-bold">
        <span className="sr-only">{messages.leaderboard.position(row.rank)}</span>
        <span aria-hidden>{row.rank}</span>
        {tied && (
          <span className="block text-[10px] font-bold leading-none text-muted-foreground">
            {messages.leaderboard.tie}
          </span>
        )}
      </span>
      <OutfitFigure outfit={row.outfit} view="head" size={36} decorative />
      <span className="min-w-0 flex-1 font-bold [overflow-wrap:anywhere]">
        <PlayerName pseudo={row.pseudo}>{row.pseudo}</PlayerName>
        {detail && (
          <span
            className={cn(
              "block text-xs font-semibold",
              me ? "text-game-gold-text" : "text-game-ink-soft",
            )}
          >
            {detail}
          </span>
        )}
      </span>
      {row.change !== undefined && row.change !== null && <Change change={row.change} />}
      <span className="shrink-0 font-game text-lg font-bold tabular-nums">
        <span aria-hidden>{row.points}</span>
        <span className="sr-only">{messages.leaderboard.points(row.points)}</span>
      </span>
    </RankingItem>
  );
}
