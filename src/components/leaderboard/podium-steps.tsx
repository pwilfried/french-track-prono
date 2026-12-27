"use client";

import { useId, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { Outfit } from "@/domain/outfit";
import { cn } from "@/lib/utils";

import { OutfitFigure } from "./outfit-figure";
import { PlayerCard } from "./player-card";

/** One step of the podium as the browser gets it: no player id (#1544). */
export type PodiumStep = {
  rank: number;
  pseudo: string;
  points: number;
  outfit: Outfit;
  club: string | null;
  me: boolean;
};

// Drawn 2-1-3 (#551): the order in the list stays 1-2-3 for screen readers.
const STEPS = [
  { order: "order-2", block: "h-28 bg-game-medal-gold" },
  { order: "order-1", block: "h-25 bg-game-medal-silver" },
  { order: "order-3", block: "h-24 bg-game-medal-bronze" },
];

/** The busts on their steps; touching one opens the player's card under the podium (#342). */
export function PodiumSteps({ steps, total }: { steps: PodiumStep[]; total: number }) {
  const [open, setOpen] = useState<number | null>(null);
  const cardId = useId();
  const shown = open === null ? undefined : steps[open];
  return (
    <div className="flex flex-col gap-2">
      <ol
        aria-label={messages.leaderboard.podium}
        className="-mx-4 flex items-end justify-center gap-1 bg-game-tartan px-4 pt-3"
      >
        {steps.map((step, index) => {
          const { order, block } = STEPS[index]!;
          return (
            <li
              key={index}
              aria-current={step.me ? "true" : undefined}
              aria-label={messages.leaderboard.podiumPlace(step.rank, step.pseudo, step.points)}
              className={cn("w-1/3 min-w-0", order)}
            >
              <button
                type="button"
                aria-label={messages.playerCard.open(step.pseudo)}
                aria-expanded={open === index}
                aria-controls={open === index ? cardId : undefined}
                onClick={() => setOpen(open === index ? null : index)}
                className="flex w-full flex-col items-center focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                <OutfitFigure
                  outfit={step.outfit}
                  view="bust"
                  size={96}
                  decorative
                  className="-mb-0.5 h-auto w-full max-w-24"
                />
                <span
                  className={cn(
                    "relative flex w-full flex-col items-center rounded-t-md px-1 pt-1.5 text-center text-game-bib-ink",
                    block,
                  )}
                >
                  <span aria-hidden className="font-game text-3xl leading-none font-black">
                    {step.rank}
                  </span>
                  <span
                    className={cn(
                      "line-clamp-2 max-w-full text-[13px] leading-tight font-bold [overflow-wrap:anywhere]",
                      step.me && "rounded bg-game-night px-1 text-white",
                    )}
                  >
                    {step.pseudo}
                  </span>
                  <span className="font-game text-lg leading-tight font-extrabold tabular-nums">
                    {messages.format.pts(step.points)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {shown && (
        <div id={cardId}>
          <PlayerCard
            pseudo={shown.pseudo}
            outfit={shown.outfit}
            club={shown.club}
            rank={shown.rank}
            total={total}
            me={shown.me}
          />
        </div>
      )}
    </div>
  );
}
