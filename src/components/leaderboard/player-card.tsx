import { messages } from "@/app/messages.fr";
import type { Outfit } from "@/domain/outfit";

import { OutfitFigure } from "./outfit-figure";
import { ReportPseudo } from "./pseudo-report";

/**
 * The minimal card of a player, opened from a ranking (#342): pseudo, the figure with its bib
 * (#2584), club and rank.
 * Never the e-mail, the sex or the disciplines. The pseudo of another player can be reported
 * (#2388).
 */
export function PlayerCard({
  pseudo,
  outfit,
  club,
  rank,
  total,
  me = false,
}: {
  pseudo: string;
  outfit: Outfit;
  club: string | null;
  rank: number;
  total: number;
  /** The card of the player who reads it. */
  me?: boolean;
}) {
  const text = messages.playerCard;
  return (
    <section
      aria-label={text.label(pseudo)}
      className="flex flex-col rounded-2xl border border-border bg-background p-3 text-foreground"
    >
      <div className="flex items-center gap-3">
        <OutfitFigure outfit={outfit} view="bust" size={80} />
        <dl className="min-w-0 flex-1">
          <dt className="sr-only">{text.pseudo}</dt>
          <dd className="font-game text-xl leading-tight font-black uppercase [overflow-wrap:anywhere]">
            {pseudo}
          </dd>
          <dt className="sr-only">{text.club}</dt>
          <dd className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {club ?? text.noClub}
          </dd>
          <dt className="sr-only">{text.rank}</dt>
          <dd className="text-sm font-bold tabular-nums">{text.rankOf(rank, total)}</dd>
        </dl>
      </div>
      {!me && <ReportPseudo pseudo={pseudo} outfit={outfit} />}
    </section>
  );
}
