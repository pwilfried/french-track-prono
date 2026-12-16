import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { MedalDot } from "@/components/game/medal-dot";
import type { Bib as BibValue } from "@/domain/bib";
import type { Podium } from "@/domain/podium-draft";
import { cn } from "@/lib/utils";

const PLACES = [
  ["first", 1],
  ["second", 2],
  ["third", 3],
] as const;

/** One player's podium, revealed after the lock. Mine is ringed with gold. */
export function RevealedPredictionCard({
  pseudo,
  bib,
  podium,
  joker,
  mine,
  flair = false,
  nameOf,
  children,
}: {
  pseudo: string;
  bib: BibValue;
  podium: Podium;
  /** The league joker played on it (#1090), named, when the reveal shows one league. */
  joker?: string | null;
  mine: boolean;
  flair?: boolean;
  nameOf: (athleteId: string) => string;
  children?: React.ReactNode;
}) {
  return (
    <li
      aria-current={mine ? "true" : undefined}
      className={cn(
        "flex flex-col gap-2.5 rounded-card border bg-game-card p-3.5 text-game-ink",
        mine ? "border-2 border-game-medal-gold-ink" : "border-game-edge",
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5 font-bold">
        <Bib number={String(bib.number)} band={bib.color} size="sm" tone={mine ? "me" : "plain"} />
        <span className="min-w-0 flex-1 truncate">{mine ? messages.reveal.me : pseudo}</span>
        {flair && (
          <span className="shrink-0 rounded-full bg-game-win px-2 py-0.5 text-xs font-extrabold text-game-night">
            {messages.reveal.flair}
          </span>
        )}
        {joker && (
          <span className="shrink-0 rounded-full bg-game-cream px-2 py-0.5 text-xs font-extrabold text-game-night ring-1 ring-game-chip-line">
            {messages.reveal.joker(joker)}
          </span>
        )}
      </div>
      <ol className="flex flex-col gap-1.5">
        {PLACES.map(([slot, rank]) => (
          <li key={slot} className="flex items-center gap-2.5">
            <MedalDot rank={rank} size="sm" />
            <span className="sr-only">{messages.reveal.places[slot]}</span>
            <span className="min-w-0 font-sans break-words">{nameOf(podium[slot])}</span>
          </li>
        ))}
      </ol>
      {flair && <p className="text-sm text-game-ink-soft">{messages.reveal.flairLine}</p>}
      {children}
    </li>
  );
}
