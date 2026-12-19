import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";

/**
 * The pages of a long general ranking (#1854): « Précédents » and « Voir plus » around the range
 * of players shown. A button that leads nowhere is left out, never greyed.
 */
export function RankingPages({
  page,
  pages,
  players,
  size,
  hrefOf,
}: {
  page: number;
  pages: number;
  players: number;
  /** Players per page. */
  size: number;
  hrefOf: (page: number) => string;
}) {
  const text = messages.ranking.pages;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, players);
  return (
    <nav aria-label={text.label} className="flex items-center justify-between gap-2">
      {page > 1 ? (
        <Link href={hrefOf(page - 1)} className={buttonVariants({ variant: "outline" })}>
          {text.previous}
        </Link>
      ) : (
        <span />
      )}
      <p className="text-center text-sm text-game-ink-soft tabular-nums">
        {text.range(from, to, players)}
      </p>
      {page < pages ? (
        <Link href={hrefOf(page + 1)} className={buttonVariants({ variant: "outline" })}>
          {text.next}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
