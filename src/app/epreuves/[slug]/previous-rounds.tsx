import Link from "next/link";
import { CountryFlag } from "@/components/athletes/country-flag";
import type { PreviousRound } from "@/domain/event";
import { numberRounds } from "@/domain/rounds";
import { athleteHref } from "@/domain/redirect";
import { messages } from "../../messages.fr";

/**
 * The marks of the earlier rounds, folded. Kept on a finished final in the game look
 * (#1453): « game » draws it as a night card, « plain » as before the result.
 */
export function PreviousRounds({
  rounds,
  slug,
  tone,
}: {
  rounds: PreviousRound[];
  slug: string;
  tone: "plain" | "game";
}) {
  if (rounds.length === 0) return null;
  const game = tone === "game";
  const soft = game ? "text-game-ink-soft" : "text-muted-foreground";
  const line = game ? "border-game-edge" : "border-border";
  return (
    <details
      className={
        game
          ? "rounded-[14px] bg-game-card ring-1 ring-game-edge"
          : "mx-auto mt-4 w-full max-w-md px-4"
      }
    >
      <summary
        className={`flex cursor-pointer items-center ${game ? "min-h-12 px-4 font-semibold" : "min-h-11 font-bold"}`}
      >
        {messages.rounds.previous(rounds.length)}
      </summary>
      <div className={`mt-2 flex flex-col gap-4 ${game ? "px-4 pb-2" : ""}`}>
        {numberRounds(rounds).map((round) => (
          <section key={round.slug} aria-label={messages.rounds.label(round.round, round.number)}>
            <h3
              className={
                game
                  ? `text-sm font-semibold ${soft}`
                  : `text-xs font-bold uppercase tracking-wider ${soft}`
              }
            >
              {messages.rounds.label(round.round, round.number)},{" "}
              {messages.events.status[round.status]}
            </h3>
            {round.results.length === 0 ? (
              <p className={`mt-1 text-sm ${soft}`}>{messages.rounds.noResult}</p>
            ) : (
              <ol className="mt-1 flex flex-col">
                {round.results.map((r) => (
                  <li
                    key={r.athleteId}
                    className={`flex min-h-11 items-center gap-3 border-b py-1.5 ${line}`}
                  >
                    <span className={`w-6 shrink-0 text-center font-mono text-sm ${soft}`}>
                      {r.rank}
                    </span>
                    <span aria-hidden="true">
                      <CountryFlag code={r.countryCode} />
                    </span>
                    <Link
                      href={athleteHref(r.slug, `/epreuves/${slug}`)}
                      className="min-w-0 flex-1 break-words font-semibold"
                    >
                      {r.name}
                    </Link>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {r.mark ?? ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
      </div>
    </details>
  );
}
