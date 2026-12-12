import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import type { Bib as BibValue } from "@/domain/bib";
import { cn } from "@/lib/utils";

/** The player's bib shown large with the pseudo and the club under it (the same bib as everywhere). */
export function BibPreview({
  bib,
  pseudo,
  club,
  className = "",
}: {
  bib: BibValue;
  pseudo?: string;
  club?: string;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={[messages.game.bib(String(bib.number)), pseudo, club].filter(Boolean).join(", ")}
      className={cn("flex flex-col items-center gap-1.5 text-center", className)}
    >
      <span aria-hidden="true">
        <Bib number={String(bib.number)} band={bib.color} size="lg" />
      </span>
      <span
        aria-hidden="true"
        className="max-w-full font-game text-xl leading-tight font-black uppercase [overflow-wrap:anywhere]"
      >
        {pseudo ?? "\u00a0"}
      </span>
      {club ? (
        <span aria-hidden="true" className="max-w-full text-sm text-muted-foreground">
          {club}
        </span>
      ) : null}
    </div>
  );
}
