import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { cn } from "@/lib/utils";

const text = messages.game;

export type PodiumStep = {
  key: string;
  /** The rank printed on the step (a tie shares it). */
  rank: number;
  name: string;
  /** Already worded (« 13 pts »). */
  score: string;
  mine?: boolean;
  /** Printed on the step instead of the number (« 1er »). */
  rankLabel?: string;
  /** The player's head (their bib in the back-office), above the name. */
  bib?: ReactNode;
};

/** Medal token and height of the three steps, first to third. */
const STEPS = [
  { medal: "bg-game-medal-gold", height: "h-32", rank: "text-5xl", score: "text-base" },
  { medal: "bg-game-medal-silver", height: "h-24", rank: "text-4xl", score: "text-[15px]" },
  { medal: "bg-game-medal-bronze", height: "h-[4.5rem]", rank: "text-3xl", score: "text-[15px]" },
];

/** The first one in the middle, the second on its left, the third on its right. */
const DISPLAY_ORDER = [1, 0, 2];

/**
 * A podium of up to three steps (#1485, game direction): medal tokens gold, silver and bronze,
 * the leader taller and in the middle, on a chequered line. Long names wrap above their step;
 * the player's own name is bold. Shared by every screen that ends a race.
 */
export function Podium({
  steps,
  label = text.podium,
}: {
  steps: readonly PodiumStep[];
  label?: string;
}) {
  const shown = DISPLAY_ORDER.filter((i) => steps[i]);
  return (
    <section aria-label={label} className="flex flex-col">
      <ol className="grid grid-cols-3 items-end gap-2">
        {shown.map((i) => {
          const step = steps[i]!;
          const look = STEPS[i]!;
          return (
            <li
              key={step.key}
              aria-current={step.mine ? "true" : undefined}
              className="flex min-w-0 flex-col text-center"
              style={{ gridColumnStart: DISPLAY_ORDER.indexOf(i) + 1 }}
            >
              {step.bib && <span className="mb-1 flex justify-center">{step.bib}</span>}
              <span
                className={cn(
                  "mb-1.5 text-[13px] leading-tight break-words",
                  step.mine ? "font-extrabold" : "font-semibold",
                )}
              >
                {step.name}
              </span>
              <span
                className={cn(
                  "flex flex-col items-center justify-center rounded-t-md font-game font-black text-game-night tabular-nums",
                  look.medal,
                  look.height,
                )}
              >
                <span className={cn("leading-none", look.rank)}>{step.rankLabel ?? step.rank}</span>
                <span className={cn("font-bold", look.score)}>{step.score}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <div
        aria-hidden="true"
        className="h-2 bg-[repeating-linear-gradient(90deg,#fff_0_8px,#111214_8px_16px)]"
      />
    </section>
  );
}
