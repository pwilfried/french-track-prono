import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

import { PodiumSteps } from "./podium-steps";
import type { LeaderboardRow } from "./ranking-row";

/**
 * The first three of a ranking on a podium (#551), steps 2-1-3, with their medals, pseudos and
 * points (#2584: in busts); the player's own pseudo is marked. Nothing while nobody has points.
 */
export function Podium({
  rows,
  meId,
  total = rows.length,
  status = "ready",
}: {
  rows: LeaderboardRow[];
  meId?: string;
  /** Every player ranked, when the rows are a page of the ranking (#1854). */
  total?: number;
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

  // Field by field: the steps are a client component, so no player id (#1544).
  const steps = top.map((row) => ({
    rank: row.rank,
    pseudo: row.pseudo,
    points: row.points,
    outfit: row.outfit,
    club: row.club ?? null,
    me: row.userId === meId,
  }));
  return <PodiumSteps steps={steps} total={total} />;
}
