import Link from "next/link";

import { messages } from "@/app/messages.fr";
import type { ReturnedJoker } from "@/application/returned-jokers";
import { GAME_ACTION_BUTTON } from "@/components/game/game-buttons";
import { MedalDot } from "@/components/game/medal-dot";
import type { Cancellation } from "@/domain/event-cancellation";

const text = messages.cancellation;
const card =
  "flex flex-col gap-3 rounded-[14px] bg-game-card p-4 text-game-ink ring-1 ring-game-edge";

/**
 * A final that did not take place, for the player (#2302): why, my podium kept but not counted, my
 * jokers back in the hand, and the next final to predict.
 */
export function CancelledFinal({
  cancellation,
  podium,
  jokers,
  nextHref,
}: {
  cancellation: Cancellation;
  /** The names of my podium, 1st to 3rd; null: no prediction, or a visitor. */
  podium: string[] | null;
  jokers: ReturnedJoker[];
  nextHref: string | null;
}) {
  return (
    <div className="flex flex-col gap-3 px-4">
      <section aria-labelledby="finale-annulee" className={card}>
        <h2 id="finale-annulee" className="font-game text-2xl leading-none font-black uppercase">
          {text.title}
        </h2>
        <p className="text-sm break-words">
          {text.why(cancellation)}. {text.nobody}
        </p>
      </section>
      {podium && (
        <section aria-labelledby="mon-podium-annule" className={card}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="mon-podium-annule" className="text-base font-bold">
              {text.podium}
            </h2>
            <span className="shrink-0 text-sm text-game-ink-soft">{text.notCounted}</span>
          </div>
          <ol className="flex flex-col">
            {podium.map((name, i) => (
              <li
                key={i}
                className="flex min-h-11 items-center gap-3 border-t border-game-edge first:border-t-0"
              >
                <MedalDot rank={i + 1} size="sm" />
                <span className="min-w-0 font-semibold break-words">{name}</span>
              </li>
            ))}
          </ol>
          {jokers.map((j) => (
            <div key={`${j.leagueId} ${j.joker}`} className="border-t border-game-edge pt-3">
              <p className="font-bold text-game-gold-text">
                {text.jokerBack(messages.leagueJokers.name[j.joker])}
              </p>
              <p className="text-sm break-words text-game-ink-soft">
                {j.replayed ? text.jokerReplayed(j.leagueName) : text.jokerReplay(j.leagueName)}
              </p>
            </div>
          ))}
        </section>
      )}
      {nextHref && (
        <Link href={nextHref} className={GAME_ACTION_BUTTON}>
          {text.next}
        </Link>
      )}
    </div>
  );
}
