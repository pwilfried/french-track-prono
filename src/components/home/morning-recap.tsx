import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { EveningCard } from "@/domain/evening-card";

import { ShareEvening } from "./share-evening";

const text = messages.morningRecap;

/**
 * « Hier soir » (#805): the card at the top of the home page the morning after an evening the
 * player played: the points won, the place in the league, the best shot. Only the player's own
 * figures (the card of #1353), never another player's.
 */
export function MorningRecap({ card }: { card: EveningCard }) {
  const best = card.best;
  return (
    <section
      aria-labelledby="morning-recap-title"
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="morning-recap-title" className="text-base font-bold">
            {text.title}
          </h2>
          {card.competition ? (
            <p className="truncate text-sm text-muted-foreground">{card.competition}</p>
          ) : null}
        </div>
        <p className="shrink-0 text-right text-xs text-muted-foreground">
          {text.youWon}
          <span
            data-testid="morning-recap-points"
            className="mt-1 block rounded-full bg-emerald-600 px-3 py-1 text-sm font-bold tabular-nums text-white"
          >
            {card.total > 0 ? text.points(card.total) : text.zero}
          </span>
        </p>
      </div>
      {card.place ? (
        <p className="text-sm font-semibold">
          {text.place(card.place.rank, card.place.league, card.place.rankBefore)}
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {best
          ? messages.eveningCard.best(
              messages.events.name(best.discipline, best.gender),
              best.points,
              best.perfect,
              best.joker === "double",
            )
          : messages.eveningCard.noBest}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <ShareEvening />
        <Link
          href="/mes-points"
          className="inline-flex min-h-11 items-center text-sm font-bold underline underline-offset-4"
        >
          {text.detail}
        </Link>
      </div>
    </section>
  );
}
