import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { ChampionshipRankedLine } from "@/application/championship-ranking";
import { PlayerHead } from "@/components/game/player-head";
import { ChevronRight } from "@/components/game/icons";
import { cn } from "@/lib/utils";

const text = messages.championship;

const ROW = "flex min-h-[58px] items-center gap-3 px-3.5 py-2";

/**
 * The players of a championship game, best first (#2341, #2344): place, bib, pseudo, points; « Toi »
 * stands out. `hrefOf`: what the line of another player opens.
 */
export function ChampionshipRankingList<Line extends ChampionshipRankedLine>({
  lines,
  label,
  hrefOf,
}: {
  lines: Line[];
  label: string;
  hrefOf?: (line: Line) => string | null;
}) {
  return (
    <ol
      aria-label={label}
      className="divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge"
    >
      {lines.map((line) => {
        const href = line.isMe ? null : hrefOf?.(line);
        const content = (
          <>
            <span className="min-w-9 shrink-0 font-game text-xl font-black">
              {messages.leaderboard.position(line.rank)}
            </span>
            <PlayerHead outfit={line.outfit} size={36} mine={line.isMe} />
            <b className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {line.isMe ? text.me : line.pseudo}
            </b>
            <span className="shrink-0 font-game text-[22px] font-black tabular-nums">
              {line.points.toLocaleString("fr-FR")}
            </span>
            {/* The points stay in one column when only some lines open. */}
            {hrefOf && (
              <ChevronRight className={cn("size-[18px] shrink-0", !href && "invisible")} />
            )}
          </>
        );
        return (
          <li
            key={line.line}
            aria-current={line.isMe ? "true" : undefined}
            className={cn(line.isMe && "bg-game-highlight")}
          >
            {href ? (
              <Link
                href={href}
                className={cn(
                  ROW,
                  "focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none focus-visible:ring-inset",
                )}
              >
                {content}
              </Link>
            ) : (
              <div className={ROW}>{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
