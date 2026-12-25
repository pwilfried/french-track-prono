import { messages } from "@/app/messages.fr";
import type { PentathlonRankedLine } from "@/application/pentathlon";
import { Bib } from "@/components/game/bib";
import { cn } from "@/lib/utils";

import { pentathlonPoints } from "./points";

const text = messages.pentathlon.ranking;

/** The players of a pentathlon, best first (#2341): place, bib, pseudo, points; « Toi » stands out. */
export function PentathlonRankingList({ lines }: { lines: PentathlonRankedLine[] }) {
  return (
    <ol
      aria-label={text.label}
      className="divide-y divide-game-edge overflow-hidden rounded-2xl bg-game-card ring-1 ring-game-edge"
    >
      {lines.map((line) => (
        <li
          key={line.line}
          aria-current={line.isMe ? "true" : undefined}
          className={cn(
            "flex min-h-[58px] items-center gap-3 px-3.5 py-2",
            line.isMe && "bg-game-highlight",
          )}
        >
          <span className="min-w-9 shrink-0 font-game text-xl font-black">
            {messages.leaderboard.position(line.rank)}
          </span>
          <Bib number={String(line.bib.number)} band={line.bib.color} />
          <b className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {line.isMe ? text.me : line.pseudo}
          </b>
          <span className="shrink-0 font-game text-[22px] font-black tabular-nums">
            {pentathlonPoints(line.points)}
          </span>
        </li>
      ))}
    </ol>
  );
}
