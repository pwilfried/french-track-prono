import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { Check } from "@/components/game/icons";
import { Singlet } from "@/components/game/singlet";
import type { Outfit } from "@/domain/outfit";
import { cn } from "@/lib/utils";

const text = messages.roundReveal;

export type RoundSummaryAthlete = {
  athleteId: string;
  name: string;
  discipline: string;
  countryCode?: string | null;
  offers: {
    userId: string;
    pseudo: string;
    outfit: Outfit | null;
    amount: number;
    won: boolean;
    mine: boolean;
  }[];
};

/**
 * Every bid of a closed round (#604, game direction #1627): one card per athlete bid on (singlet,
 * country code, name, event, number of bids), then its bids from the highest. The winning one is
 * lit: green check, gold price pill; the player's own reads « Toi ». `hideTitle` keeps the title
 * for screen readers only (the mercato review has its own head).
 */
export function RoundSummary({
  round,
  athletes,
  hideTitle = false,
}: {
  round: number;
  athletes: RoundSummaryAthlete[];
  hideTitle?: boolean;
}) {
  return (
    <section aria-labelledby="round-summary" className="flex flex-col gap-3">
      <h2
        id="round-summary"
        className={cn("font-game text-2xl font-black uppercase", hideTitle && "sr-only")}
      >
        {text.allTitle(round)}
      </h2>
      {athletes.length === 0 ? (
        <p className="rounded-card bg-game-card p-4 text-sm text-game-ink-soft ring-1 ring-game-line">
          {text.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {athletes.map((athlete) => (
            <li key={athlete.athleteId}>
              <article
                aria-label={athlete.name}
                className="flex flex-col gap-2.5 rounded-[18px] bg-game-card p-3.5 text-game-ink ring-1 ring-game-line"
              >
                <div className="flex items-center gap-2.5">
                  <Singlet country={athlete.countryCode ?? null} size={40} />
                  <div className="min-w-0 flex-1">
                    <h3 className="break-words text-[15px] leading-tight font-bold">
                      {athlete.countryCode && (
                        <span className="text-game-ink-soft">{athlete.countryCode} </span>
                      )}
                      {athlete.name}
                    </h3>
                    <p className="text-xs text-game-ink-soft">
                      {athlete.discipline}, {text.offers(athlete.offers.length)}
                    </p>
                  </div>
                </div>
                <ol className="flex flex-col gap-1 text-sm">
                  {athlete.offers.map((offer) => (
                    <li
                      key={offer.userId}
                      className={cn(
                        "flex min-h-11 items-center gap-2 rounded-[10px] px-2.5",
                        offer.won && "bg-game-win/15",
                      )}
                    >
                      {offer.won ? (
                        <Check
                          role="img"
                          aria-hidden={undefined}
                          aria-label={text.winnerMark}
                          className="size-4 shrink-0 text-game-win-text"
                          strokeWidth={3}
                        />
                      ) : (
                        <span aria-hidden className="w-4 shrink-0" />
                      )}
                      {offer.outfit && (
                        <Bib
                          number={String(offer.outfit.number)}
                          band={offer.outfit.color}
                          size="sm"
                        />
                      )}
                      <span className={cn("min-w-0 flex-1 break-words", offer.won && "font-bold")}>
                        {offer.mine ? text.you : offer.pseudo}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 font-game tabular-nums",
                          offer.won
                            ? "rounded-md bg-game-gold px-1.5 text-[17px] leading-[1.3] font-black text-game-night"
                            : "text-base font-extrabold",
                        )}
                      >
                        {messages.catalogue.price(offer.amount)}
                      </span>
                    </li>
                  ))}
                </ol>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
