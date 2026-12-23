import Link from "next/link";
import type { ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import { PAGE_TITLE } from "@/components/game/section-title";
import { cn } from "@/lib/utils";

const text = messages.howItWorks;

export type HowItWorksProps = {
  /** The scale: points for one athlete at the right place, for a perfect podium. */
  exactPoints: number;
  perfectPoints: number;
  /** The three steps on one line, titles only (the player's home, #526). */
  compact?: boolean;
  /** The title: « Comment ça marche » unless told (« Et pour de vrai ? » after the trial race). */
  title?: string;
  /** Shown next to the title: the player's home puts its × there. */
  action?: ReactNode;
};

/**
 * « Comment ça marche » (#439), game direction (#2101): three steps with their big gold figure in
 * one card, and a link to the rules. The visitor's home shows it, and so does the player's until a
 * first prediction (#476), on one line (#526).
 */
export function HowItWorks({
  exactPoints,
  perfectPoints,
  compact,
  title = text.title,
  action,
}: HowItWorksProps) {
  return (
    <section aria-labelledby="how-it-works" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="how-it-works" className={`${PAGE_TITLE} text-2xl`}>
          {title}
        </h2>
        {action}
      </div>
      <ol
        className={cn(
          "rounded-2xl border border-game-edge bg-game-card text-game-ink",
          compact
            ? "grid grid-cols-3 divide-x divide-game-edge"
            : "flex flex-col divide-y divide-game-edge",
        )}
      >
        {text.steps(exactPoints, perfectPoints).map((step, i) => (
          <li
            key={step.title}
            className={cn(
              "flex",
              compact ? "flex-col items-center gap-1 p-3 text-center" : "items-start gap-4 p-4",
            )}
          >
            <span
              aria-hidden="true"
              className="w-6 flex-none text-center font-game text-4xl font-black leading-none text-game-gold-text"
            >
              {i + 1}
            </span>
            <div className="flex flex-col gap-1">
              <h3 className={cn("font-bold", compact ? "text-sm leading-snug" : "text-base")}>
                {step.title}
              </h3>
              <p className={cn("text-sm leading-snug text-game-ink-soft", compact && "sr-only")}>
                {step.text}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <Link
        href="/regles"
        className="inline-flex min-h-11 items-center self-start text-sm font-bold underline underline-offset-4"
      >
        {messages.rules.allRules}
      </Link>
    </section>
  );
}
