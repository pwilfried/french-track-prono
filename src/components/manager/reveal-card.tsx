import { messages } from "@/app/messages.fr";
import { Singlet } from "@/components/game/singlet";
import { cn } from "@/lib/utils";

const text = messages.roundReveal;

export type RevealCardProps = {
  card: {
    name: string;
    discipline: string;
    countryCode?: string | null;
    amount: number;
    won: boolean;
    winner: { pseudo: string; amount: number } | null;
  };
  /** Face down until revealed: « Offre cachée » and the amount of the bid only. */
  revealed: boolean;
};

/** The back of a card: tartan lanes and a finish-line checker (boards/1627). */
function CardBack({ amount, className }: { amount: number; className?: string }) {
  return (
    <div
      className={cn(
        "relative flex min-h-[172px] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl bg-game-tartan p-2.5 text-center text-white",
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-0 bg-[repeating-linear-gradient(180deg,transparent_0_26px,rgb(255_255_255/0.5)_26px_28px)]"
      />
      <span
        aria-hidden
        className="absolute inset-y-0 right-1.5 w-2 bg-[linear-gradient(45deg,var(--game-finish)_25%,transparent_25%,transparent_75%,var(--game-finish)_75%),linear-gradient(45deg,var(--game-finish)_25%,var(--game-lane)_25%,var(--game-lane)_75%,var(--game-finish)_75%)] [background-position:0_0,5px_5px] [background-size:10px_10px]"
      />
      <b className="relative pr-3 font-game text-xl leading-none font-black uppercase">
        {text.hiddenLabel}
      </b>
      <span className="relative rounded-full bg-game-night px-2.5 py-0.5 text-[13px] font-extrabold">
        {text.yourBid(amount)}
      </span>
    </div>
  );
}

/**
 * One of the player's bids at the end of a round (#604, game direction #1627): face down (tartan
 * and checker back, the amount), then turned over like the duel cards (#1588): a green banner and
 * « GAGNÉ » when won, a coral (light theme: red) one and the winner when lost. Without motion
 * (`prefers-reduced-motion`) the face shows, still.
 */
export function RevealCard({ card, revealed }: RevealCardProps) {
  if (!revealed) {
    return (
      <article aria-label={text.hiddenLabel} className="h-full">
        <CardBack amount={card.amount} className="h-full" />
      </article>
    );
  }
  return (
    <div className="h-full [perspective:600px]">
      <div className="grid h-full [transform-style:preserve-3d] motion-safe:animate-card-flip">
        <article
          aria-label={text.cardLabel(card.name, card.won)}
          className={cn(
            "col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl bg-game-card text-game-ink ring-2 ring-inset [backface-visibility:hidden]",
            card.won ? "ring-game-win" : "ring-game-alert-text",
          )}
        >
          <p
            className={cn(
              "text-center font-game text-lg leading-[30px] font-black",
              card.won ? "bg-game-win text-game-night" : "bg-game-alert-text text-game-page",
            )}
          >
            {card.won ? text.won : text.lost}
          </p>
          <div className="flex flex-1 flex-col items-center gap-1.5 px-2.5 py-3 text-center">
            <Singlet country={card.countryCode ?? null} size={48} />
            <p className="min-w-0 break-words text-sm font-bold">
              {card.countryCode && <span className="text-game-ink-soft">{card.countryCode} </span>}
              {card.name}
            </p>
            <p className="text-xs text-game-ink-soft">{card.discipline}</p>
            <p className="break-words text-xs text-game-ink-soft">
              {card.won
                ? text.wonLine(card.amount)
                : card.winner && text.lostLine(card.winner.pseudo, card.winner.amount)}
            </p>
          </div>
        </article>
        <span
          aria-hidden
          className="col-start-1 row-start-1 hidden rounded-2xl bg-game-tartan [backface-visibility:hidden] [transform:rotateY(180deg)] motion-safe:block"
        />
      </div>
    </div>
  );
}
