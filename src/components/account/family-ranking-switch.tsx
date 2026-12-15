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
  game = false,
}: {
  defaultOn?: boolean;
  animals?: readonly Animal[];
  /** The game direction (#1608): in a tile, the track in the game tokens. */
  game?: boolean;
}) {
  const [on, setOn] = useState(defaultOn);
  const labelId = useId();
  const helpId = useId();
  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        game && "rounded-2xl border-2 border-game-edge bg-game-inset p-3.5",
      )}
    >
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
          className={cn(
            "inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-4 rounded-full",
            game ? "focus-visible:ring-game-gold" : "focus-visible:ring-ring",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-12 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none",
              on
                ? game
                  ? "bg-game-action"
                  : "bg-primary"
                : game
                  ? "bg-game-edge-strong"
                  : "bg-muted-foreground/40",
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
      <p
        id={helpId}
        aria-live="polite"
        className={cn("text-sm", game ? "text-game-ink-soft" : "text-muted-foreground")}
      >
        {on ? text.switchOn(animals.map((a) => text.plural[a])) : text.switchOff}
      </p>
      <p className={cn("text-sm", game ? "text-game-ink-soft" : "text-muted-foreground")}>
        {text.privacy}
      </p>
    </div>
  );
}
