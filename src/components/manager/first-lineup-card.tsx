"use client";

import Link from "next/link";
import { useState } from "react";
import { Check } from "@/components/game/icons";

import { messages } from "@/app/messages.fr";
import { FIRST_LINEUP_STEPS, type FirstLineupStep } from "@/domain/manager-build";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

const text = messages.lineup.first;

export type FirstLineupCardProps = {
  done: Record<FirstLineupStep, boolean>;
  current: FirstLineupStep | null;
  /** The match sheet of the next competition, where the current step is done. */
  href: string | null;
  rulesLines: string[];
};

/**
 * « Ton premier alignement » (#1037): four steps ticked as the player goes, a button to the
 * current one, and « Comment sont calculés les points ? » in a sheet over the page.
 */
export function FirstLineupCard({ done, current, href, rulesLines }: FirstLineupCardProps) {
  const [rules, setRules] = useState(false);
  return (
    <section
      aria-labelledby="first-lineup"
      className="flex flex-col gap-3 rounded-card bg-game-card p-4 text-game-ink ring-1 ring-game-line"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="first-lineup" className="font-game text-2xl leading-none font-black uppercase">
          {text.title}
        </h2>
        <p className="text-sm text-game-ink-soft">{text.subtitle}</p>
      </div>
      <ol className="flex flex-col gap-1.5">
        {FIRST_LINEUP_STEPS.map((step, i) => (
          <li
            key={step}
            aria-current={step === current ? "step" : undefined}
            aria-label={(done[step] ? text.done : text.todo)(text.steps[step])}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold",
              step === current ? "bg-game-gold text-game-night" : "bg-game-tile",
              done[step] && "bg-game-win/20 text-game-ink",
            )}
          >
            <span aria-hidden="true" className="w-4 text-center font-game font-bold">
              {done[step] ? <Check className="mx-auto" /> : i + 1}
            </span>
            <span className="min-w-0 flex-1 break-words">
              {text.steps[step]}
              {step === "tactical" && <span className="font-normal"> ({text.optional})</span>}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-game-ink-soft">{text.forgot}</p>
      {href && current && (
        <Link
          href={href}
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-game-action px-5 font-game text-xl font-extrabold text-white uppercase shadow-[0_3px_0_var(--game-action-shadow)]"
        >
          {text.go}
        </Link>
      )}
      <button
        type="button"
        onClick={() => setRules(true)}
        className="inline-flex min-h-11 items-center justify-center text-sm font-bold underline underline-offset-4"
      >
        {text.rules}
      </button>
      <BottomSheet open={rules} onClose={() => setRules(false)} title={text.rulesTitle}>
        <ul className="flex flex-col gap-3 px-4 pb-6 text-sm">
          {rulesLines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </BottomSheet>
    </section>
  );
}
