"use client";

import { useId, useState } from "react";

import { messages } from "@/app/messages.fr";
import type { Animal } from "@/domain/band";
import { cn } from "@/lib/utils";

const text = messages.familyRanking;

/**
 * « Apparaître dans le classement de ma famille » (#1342), off by default: the disciplines stay
 * private until the player agrees. Sends `familyRanking=on` with its form when on. `animals` are
 * the player's families, named in the help line.
 */
export function FamilyRankingSwitch({
  defaultOn = false,
  animals = [],
}: {
  defaultOn?: boolean;
  animals?: readonly Animal[];
}) {
  const [on, setOn] = useState(defaultOn);
  const labelId = useId();
  const helpId = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span id={labelId} className="min-w-0 font-bold">
          {text.switchLabel}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          aria-describedby={helpId}
          onClick={() => setOn(!on)}
          className="inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring rounded-full"
        >
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-12 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none",
              on ? "bg-primary" : "bg-muted-foreground/40",
            )}
          >
            <span
              className={cn(
                "size-6 rounded-full bg-background shadow transition-transform motion-reduce:transition-none",
                on && "translate-x-5",
              )}
            />
          </span>
        </button>
      </div>
      {on && <input type="hidden" name="familyRanking" value="on" />}
      <p id={helpId} aria-live="polite" className="text-sm text-muted-foreground">
        {on ? text.switchOn(animals.map((a) => text.plural[a])) : text.switchOff}
      </p>
      <p className="text-sm text-muted-foreground">{text.privacy}</p>
    </div>
  );
}
