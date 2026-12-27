import { messages } from "@/app/messages.fr";
import { figureOf } from "@/components/game/figure-outfit";
import { PlayerFigure } from "@/components/game/player-figure";
import type { Outfit } from "@/domain/outfit";
import { cn } from "@/lib/utils";

/** The player in their outfit, with the pseudo and the club under them. */
export function FigurePreview({
  outfit,
  pseudo,
  club,
  className = "",
}: {
  outfit: Outfit;
  pseudo?: string;
  club?: string;
  className?: string;
}) {
  const text = messages.game;
  const figure = text.figure(
    messages.band.animals[outfit.animal],
    outfit.number,
    outfit.accessory === "none" ? null : text.figureAccessories[outfit.accessory],
  );
  return (
    <div
      role="img"
      aria-label={[figure, pseudo, club].filter(Boolean).join(", ")}
      className={cn("flex flex-col items-center gap-1.5 text-center", className)}
    >
      <PlayerFigure outfit={figureOf(outfit)} size={112} decorative />
      <span
        aria-hidden="true"
        className="max-w-full font-game text-xl leading-tight font-black uppercase [overflow-wrap:anywhere]"
      >
        {pseudo ?? " "}
      </span>
      {club ? (
        <span aria-hidden="true" className="max-w-full text-sm text-muted-foreground">
          {club}
        </span>
      ) : null}
    </div>
  );
}
