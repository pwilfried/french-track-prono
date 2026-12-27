import Link from "next/link";

import { ChevronRight } from "@/components/game/icons";

import { messages } from "../../messages.fr";
import { reportsHref } from "./href";

const text = messages.adminPlayers;

/** What the players reported and nobody handled yet, on « Joueurs » and « Ligues », or only what
 * waits on one player; nothing at 0. */
export function ReportsCard({ count, playerId }: { count: number; playerId?: string }) {
  if (count === 0) return null;
  return (
    <Link
      href={reportsHref(playerId)}
      className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card p-3.5"
    >
      <span className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-primary px-2 font-game text-lg font-bold tabular-nums text-primary-foreground">
        {count}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">{text.toHandle}</span>
        <span className="text-sm text-muted-foreground">{text.toHandleHelp}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
