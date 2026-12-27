import { messages } from "@/app/messages.fr";
import { CountryFlag } from "@/components/athletes/country-flag";
import type { EventGender, ResultLine } from "@/domain/event";
import { emptyPodiumRanks } from "@/domain/official-result";
import { podiumSteps } from "@/domain/podium";
import { cn } from "@/lib/utils";

/** Cap colour and height of each step, as in the validated mock-up (#1625). */
const STEP = {
  1: { cap: "bg-game-medal-gold", height: "h-[100px]" },
  2: { cap: "bg-game-medal-silver", height: "h-[76px]" },
  3: { cap: "bg-game-medal-bronze", height: "h-[56px]" },
} as const;

const DISPLAY_ORDER = [2, 1, 3] as const;

/**
 * The official podium in the game direction (#1625): white steps with a medal cap on the tartan
 * track, the athletes, their country and their mark above each step. Ties share a step;
 * a place nobody took says so, with the sentence that explains it (#2382).
 * It does not change with the theme.
 */
export function OfficialPodium({
  results,
  gender,
}: {
  results: ResultLine[];
  gender: EventGender;
}) {
  const steps = podiumSteps(results);
  const empty = emptyPodiumRanks(results);
  return (
    <section aria-label={messages.event.podium} className="bg-game-tartan px-4 pt-4">
      <ol className="mx-auto flex max-w-md items-end justify-center gap-2">
        {DISPLAY_ORDER.map((rank) => {
          const step = steps.find((s) => s.rank === rank)!;
          const look = STEP[rank];
          return (
            <li key={rank} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              {empty.includes(rank) && (
                <p className="text-sm text-white">{messages.event.emptyStep}</p>
              )}
              <ul className="flex flex-col items-center gap-1 text-center text-white empty:hidden">
                {step.athletes.map((athlete) => (
                  <li key={athlete.athleteId} className="flex min-w-0 flex-col items-center">
                    <span className="max-w-full break-words text-base leading-tight font-bold">
                      {athlete.name}
                    </span>
                    <span className="text-[13px]">
                      <span aria-hidden="true">
                        <CountryFlag code={athlete.countryCode} />
                      </span>
                      <span className="sr-only">{athlete.countryCode}</span>
                      {athlete.mark && (
                        <span className="font-game text-base font-black tabular-nums">
                          {" "}
                          {athlete.mark}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div
                className={cn(
                  "flex w-full flex-col rounded-t-md bg-white font-game font-black text-game-night",
                  look.height,
                )}
              >
                <span aria-hidden="true" className={cn("h-2 rounded-t-md", look.cap)} />
                <span
                  aria-hidden="true"
                  className="flex flex-1 items-center justify-center text-5xl leading-none"
                >
                  {rank}
                </span>
                <span className="sr-only">{messages.event.podiumStep(rank)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      {empty.length > 0 && (
        <p className="mx-auto max-w-md py-3 text-sm font-semibold text-white">
          {messages.event.incompletePodium(results.length, empty, gender)}
        </p>
      )}
    </section>
  );
}
