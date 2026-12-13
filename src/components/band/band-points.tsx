import { messages } from "@/app/messages.fr";
import { Bib } from "@/components/game/bib";
import { SECTION_TITLE } from "@/components/game/section-title";
import type { Animal as AnimalName, BandPoints as BandPointsValue } from "@/domain/band";

import { Animal } from "./animal";

const text = messages.band;

/**
 * « Tes familles » (#768, #1489): the season's points per family as lanes on the tartan, each with
 * a bib that runs toward the finish line as the points grow (gold for the player's own family,
 * the animal on top), then the next animal within reach.
 */
export function BandPoints({
  band,
  animal,
  toReach,
}: {
  band: BandPointsValue[];
  animal: AnimalName | null;
  toReach: { animal: AnimalName; points: number } | null;
}) {
  const top = Math.max(1, ...band.map((b) => b.points));
  return (
    <section aria-labelledby="band" className="flex flex-col gap-2">
      <h2 id="band" className={SECTION_TITLE}>
        {text.title}
      </h2>
      <p className="text-sm text-game-ink-soft">
        {toReach
          ? text.toReach(
              toReach.points,
              text.families[toReach.animal],
              text.animals[toReach.animal],
            )
          : animal
            ? text.becameHint
            : text.noAnimalHint}
      </p>
      <ul className="relative -mx-4 bg-game-tartan after:absolute after:inset-y-0 after:right-0 after:w-2 after:bg-[repeating-conic-gradient(var(--game-finish)_0_25%,white_0_50%)] after:bg-[length:8px_8px] after:content-['']">
        {band.map((b) => {
          const mine = b.animal === animal;
          return (
            <li
              key={b.animal}
              data-mine={mine}
              className="relative flex min-h-[53px] items-center gap-3 border-b border-game-lane/70 py-2 pr-6 pl-4 text-white last:border-b-0"
            >
              <Animal kind={b.animal} className="size-8 rounded-full bg-game-inset" />
              <span className="min-w-0 max-w-[45%] text-sm leading-tight font-bold break-words">
                {text.families[b.animal]}
                <span className="sr-only">, {text.animals[b.animal]}</span>
              </span>
              <span
                className="absolute"
                style={{ right: `calc(24px + ${(1 - b.points / top) * 42}%)` }}
              >
                <Bib number={String(b.points)} tone={mine ? "gold" : "plain"} size="md" />
                <span className="sr-only">{messages.format.pts(b.points)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
