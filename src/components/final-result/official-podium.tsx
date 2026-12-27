import { messages } from "@/app/messages.fr";
import { gameNumber } from "@/components/my-predictions/format";
import type { EventGender, ResultLine } from "@/domain/event";
import { emptyPodiumRanks } from "@/domain/official-result";
import { podiumSteps } from "@/domain/podium";
import { cn } from "@/lib/utils";

const text = messages.finalResult;

/** The 1st in the middle and highest, the 2nd on its left, the 3rd on its right. */
const ORDER = [2, 1, 3] as const;
const STEP: Record<1 | 2 | 3, { height: string; medal: string }> = {
  1: { height: "h-24", medal: "border-game-medal-gold" },
  2: { height: "h-16", medal: "border-game-medal-silver" },
  3: { height: "h-12", medal: "border-game-medal-bronze" },
};

/**
 * The official podium of a final once its result is in (#1453), on the tartan: three white steps
 * topped with their medal, the place drawn in the step, and over each step its athletes, their
 * country and mark. Tied athletes share a step; a place nobody took says
 * so, with the sentence that explains it (#2382).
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
    <section aria-label={text.podiumLabel} className="bg-game-tartan px-4 pt-5">
      <ol className="mx-auto flex max-w-md items-end gap-2">
        {ORDER.map((place) => {
          const athletes = steps.find((s) => s.rank === place)!.athletes;
          const nobody = empty.includes(place);
          return (
            <li
              key={place}
              aria-label={text.stepLabel(
                place,
                nobody ? messages.event.emptyStep : athletes.map((a) => a.name).join(", "),
              )}
              className="flex min-w-0 flex-1 flex-col items-center gap-2"
            >
              {nobody && <p className="text-sm text-game-lane">{messages.event.emptyStep}</p>}
              <ul className="flex flex-col items-center gap-1 text-center empty:hidden">
                {athletes.map((athlete) => (
                  <li key={athlete.athleteId} className="flex min-w-0 flex-col items-center">
                    <span className="max-w-full font-semibold leading-tight break-words text-game-lane">
                      {athlete.name}
                    </span>
                    <span className="text-xs text-game-lane">
                      {athlete.countryCode}{" "}
                      {athlete.mark && (
                        <span className={cn(gameNumber, "text-sm font-bold")}>{athlete.mark}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div
                aria-hidden="true"
                className={cn(
                  "flex w-full items-start justify-center rounded-t-md border-t-8 bg-game-lane pt-1 text-4xl font-black text-game-night",
                  gameNumber,
                  STEP[place].height,
                  STEP[place].medal,
                )}
              >
                {place}
              </div>
            </li>
          );
        })}
      </ol>
      {empty.length > 0 && (
        <p className="mx-auto max-w-md py-3 text-sm font-semibold text-game-lane">
          {messages.event.incompletePodium(results.length, empty, gender)}
        </p>
      )}
    </section>
  );
}
