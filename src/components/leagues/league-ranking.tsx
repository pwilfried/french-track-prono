import { messages } from "@/app/messages.fr";
import { Change, type LeaderboardRow } from "@/components/leaderboard/ranking-row";
import { PlayerCard } from "@/components/leaderboard/player-card";
import { PlayerName, RankingItem } from "@/components/leaderboard/player-name";
import { MEDAL } from "@/components/my-predictions/predict-card";
import { OutfitFigure } from "@/components/leaderboard/outfit-figure";
import { LeagueRankingList } from "./league-ranking-list";
import { cn } from "@/lib/utils";

const text = messages.leagues.page;

/** A target: a perfect podium. */
export function PerfectIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0 text-game-gold-text", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}

/** A medal on its ribbon: a winner found. */
export function WinnerIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={cn("size-4 shrink-0 text-game-medal-gold-ink", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    >
      <path d="M8 3l4 6 4-6" />
      <circle cx="12" cy="15" r="6" />
    </svg>
  );
}

/**
 * The ranking of a league (#1447): thin lines without a frame, rank (gold, silver, bronze for the
 * first three), head of the figure (#2584), pseudo with a target for a perfect podium and a medal for a winner found,
 * points in big condensed figures. My line is lit in red. The moves show only once there is one.
 */
export function LeagueRanking({ rows, meId }: { rows: LeaderboardRow[]; meId: string }) {
  if (rows.length === 0) {
    return (
      <p className="rounded-2xl bg-game-card p-4 text-game-ink-soft">
        {messages.leaderboard.empty}
      </p>
    );
  }
  const moves = rows.some((r) => r.change !== undefined && r.change !== null && r.change !== 0);
  const perfect = rows.some((r) => r.perfectPodiums > 0);
  const winner = rows.some((r) => r.perfectPodiums === 0 && r.winnersFound > 0);
  const sharing = new Map<number, number>();
  for (const row of rows) sharing.set(row.rank, (sharing.get(row.rank) ?? 0) + 1);
  return (
    <div className="flex flex-col gap-2">
      <LeagueRankingList
        // Keys by position: the lines land in a client component, so no player id (#1544, #1874).
        lines={rows.map((row, index) => {
          const me = row.userId === meId;
          const tied = (sharing.get(row.rank) ?? 0) > 1;
          return {
            key: String(index),
            me,
            node: (
              <RankingItem
                key={index}
                id={me ? "moi" : undefined}
                current={me}
                card={
                  <PlayerCard
                    pseudo={row.pseudo}
                    outfit={row.outfit}
                    club={row.club ?? null}
                    rank={row.rank}
                    total={rows.length}
                    me={me}
                  />
                }
                className={cn(
                  "scroll-mt-24 border-b border-game-edge px-2",
                  me && "rounded-xl border border-game-action bg-game-action/15",
                  row.departure && "text-game-ink-muted",
                )}
              >
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full font-game text-lg font-black tabular-nums",
                    row.rank <= 3 ? MEDAL[row.rank - 1] : "text-game-ink-soft",
                  )}
                >
                  <span className="sr-only">
                    {messages.leaderboard.position(row.rank)}
                    {tied ? ` ${messages.leaderboard.tie}` : ""}
                  </span>
                  <span aria-hidden>{row.rank}</span>
                </span>
                <OutfitFigure outfit={row.outfit} view="head" size={36} decorative />
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <PlayerName pseudo={row.pseudo}>{row.pseudo}</PlayerName>
                  {row.perfectPodiums > 0 ? (
                    <span className="flex shrink-0 items-center">
                      <PerfectIcon />
                      <span className="sr-only">{text.perfectLabel(row.perfectPodiums)}</span>
                    </span>
                  ) : row.winnersFound > 0 ? (
                    <span className="flex shrink-0 items-center">
                      <WinnerIcon />
                      <span className="sr-only">
                        {messages.leaderboard.winners(row.winnersFound)}
                      </span>
                    </span>
                  ) : null}
                  {row.departure && (
                    <span className="shrink-0 text-xs font-semibold">
                      {messages.leaderboard.departure[row.departure]}
                    </span>
                  )}
                </span>
                {moves && row.change !== undefined && row.change !== null && (
                  <Change change={row.change} />
                )}
                <span className="shrink-0 font-game text-2xl font-black tabular-nums">
                  <span aria-hidden>{row.points}</span>
                  <span className="sr-only">{messages.leaderboard.points(row.points)}</span>
                </span>
              </RankingItem>
            ),
          };
        })}
      />
      {(perfect || winner) && (
        <p
          aria-label={text.legendLabel}
          className="flex flex-wrap gap-x-4 gap-y-1 px-2 text-sm text-game-ink-soft"
        >
          {perfect && (
            <span className="inline-flex items-center gap-1.5">
              <PerfectIcon /> {text.perfect}
            </span>
          )}
          {winner && (
            <span className="inline-flex items-center gap-1.5">
              <WinnerIcon /> {text.winner}
            </span>
          )}
        </p>
      )}
    </div>
  );
}
